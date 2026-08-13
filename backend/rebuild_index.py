import os
import sys
import pandas as pd

# Add the app parent directory to python path
backend_dir = os.path.dirname(os.path.abspath(__file__))
sys.path.append(backend_dir)

from app.services.rag_engine import RAGEngine

def main():
    csv_path = os.path.join(backend_dir, "app", "data", "mule_rules_master.csv")
    index_path = os.path.join(backend_dir, "app", "data", "vector_index.faiss")
    
    print(f"Reading rules CSV from: {csv_path}")
    if not os.path.exists(csv_path):
        print(f"Error: {csv_path} not found!")
        sys.exit(1)
        
    df = pd.read_csv(csv_path)
    initial_count = len(df)
    print(f"Total rules initially: {initial_count}")
    
    # Filter out rules with "Potential hardcoded secret in attribute 'key'"
    bad_rule_pattern = "Potential hardcoded secret in attribute 'key'"
    
    # Case insensitive check
    mask = df['rule_text'].str.contains(bad_rule_pattern, case=False, na=False)
    bad_rules_df = df[mask]
    
    if len(bad_rules_df) > 0:
        print(f"Found {len(bad_rules_df)} false positive learned rules to remove:")
        for idx, row in bad_rules_df.iterrows():
            print(f"  - [{row['rule_id']}] {row['rule_text'][:80]}...")
            
        # Clean the dataframe
        df_cleaned = df[~mask]
        print(f"Rules after cleaning: {len(df_cleaned)}")
        
        # Save clean CSV
        df_cleaned.to_csv(csv_path, index=False)
        print("Successfully saved cleaned CSV.")
    else:
        print("No matching false positive rules found in CSV.")
        df_cleaned = df
        
    # Reinitialize/Rebuild RAG index
    print("Initializing RAGEngine and rebuilding FAISS vector index...")
    rag = RAGEngine(csv_path=csv_path, index_path=index_path)
    # Force reindexing
    rag.initialize(force_reindex=True)
    print("Successfully rebuilt and saved FAISS index.")

if __name__ == "__main__":
    main()
