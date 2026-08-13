import os
import pandas as pd
import faiss
import numpy as np
import pickle
from sentence_transformers import SentenceTransformer
from typing import List, Dict

class RAGEngine:
    def __init__(self, 
                 csv_path: str = "app/data/mule_rules_master.csv", 
                 index_path: str = "app/data/vector_index.faiss",
                 model_name: str = "all-MiniLM-L6-v2"):
        self.csv_path = csv_path
        self.index_path = index_path
        
        # Attempt to load model (with download fallback)
        print(f"Loading local embedding model: {model_name}...")
        try:
            # Try loading from cache first
            self.model = SentenceTransformer(model_name, local_files_only=True)
        except Exception:
            # Fallback to download if not in cache (requires internet connection once)
            print(f"Model '{model_name}' not found in local cache. Attempting to download...")
            self.model = SentenceTransformer(model_name, local_files_only=False)
        self.index = None
        self.rules_df = None
        
        # Ensure data directory exists
        os.makedirs(os.path.dirname(self.index_path), exist_ok=True)

    def initialize(self, force_reindex: bool = False):
        """Loads rules and builds/loads the FAISS index."""
        if not os.path.exists(self.csv_path):
            raise FileNotFoundError(f"Master ruleset not found at {self.csv_path}")

        self.rules_df = pd.read_csv(self.csv_path)
        
        # We'll use rule_text for semantic search
        texts = self.rules_df['rule_text'].tolist()

        if os.path.exists(self.index_path) and not force_reindex:
            print(f"Loading existing FAISS index from {self.index_path}...")
            self.index = faiss.read_index(self.index_path)
        else:
            print(f"Building FAISS index for {len(texts)} rules... (This may take a minute)")
            embeddings = self.model.encode(texts, show_progress_bar=True)
            
            # Normalize for cosine similarity
            embeddings = np.array(embeddings).astype('float32')
            faiss.normalize_L2(embeddings)
            
            # Create IndexFlatIP (Inner Product) which is for cosine similarity on normalized vectors
            self.index = faiss.IndexFlatIP(embeddings.shape[1])
            self.index.add(embeddings)
            
            # Save index
            faiss.write_index(self.index, self.index_path)
            print("FAISS index saved successfully.")

    def search(self, query: str, top_k: int = 5) -> List[Dict]:
        """Performs semantic search across the ruleset."""
        return self.search_batch([query], top_k)[0]

    def search_batch(self, queries: List[str], top_k: int = 5) -> List[List[Dict]]:
        """Performs semantic search across the ruleset for multiple queries at once."""
        if self.index is None:
            self.initialize()
            
        if not queries:
            return []
            
        # Encode and normalize all queries
        query_embeddings = self.model.encode(queries).astype('float32')
        faiss.normalize_L2(query_embeddings)
        
        # Search
        distances, indices = self.index.search(query_embeddings, top_k)
        
        batch_results = []
        for q_idx in range(len(queries)):
            results = []
            for i, idx in enumerate(indices[q_idx]):
                if idx == -1: continue
                rule = self.rules_df.iloc[idx].to_dict()
                rule['similarity'] = float(distances[q_idx][i])
                results.append(rule)
            batch_results.append(results)
            
        return batch_results

    def add_rules(self, new_rules: List[Dict]):
        """Dynamically adds new rules to the index (Continuous Learning)."""
        if not new_rules: return
        
        new_df = pd.DataFrame(new_rules)
        
        # Align columns to match CSV order strictly
        if self.rules_df is not None:
            new_df = new_df[self.rules_df.columns]
        else:
            cols = ['rule_id', 'rule_text', 'severity', 'category', 'component', 'remediation']
            new_df = new_df[cols]
            
        texts = new_df['rule_text'].tolist()
        
        # Encode and normalize
        embeddings = self.model.encode(texts).astype('float32')
        faiss.normalize_L2(embeddings)
        
        # Add to FAISS
        self.index.add(embeddings)
        
        # Append to CSV
        new_df.to_csv(self.csv_path, mode='a', header=False, index=False)
        
        # Update local DF
        if self.rules_df is not None:
            self.rules_df = pd.concat([self.rules_df, new_df], ignore_index=True)
        else:
            self.rules_df = new_df
        
        # Persist revised index
        faiss.write_index(self.index, self.index_path)
        print(f"Added {len(new_rules)} new rules to the knowledge base.")

if __name__ == "__main__":
    # Test script for local execution
    # Adjusted paths for relative execution from /backend
    engine = RAGEngine(csv_path="backend/app/data/mule_rules_master.csv", 
                       index_path="backend/app/data/vector_index.faiss")
    engine.initialize()
    
    test_query = "Salesforce connector using string concatenation in SOQL"
    res = engine.search(test_query)
    for r in res:
        print(f"[{r['severity']}] (Sim: {r['similarity']:.2f}) {r['rule_text']}")
