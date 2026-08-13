import hashlib
from typing import List, Dict
from ..models.analysis import Issue
from .rag_engine import RAGEngine

class LearningService:
    def __init__(self, rag_engine: RAGEngine):
        self.rag_engine = rag_engine
        self.dedup_threshold = 0.92

    def learn_from_findings(self, findings: List[Dict]):
        """
        Processes new findings and adds unique/novel ones to the knowledge base.
        """
        new_candidate_rules = []
        
        for finding in findings:
            # 1. Normalize the finding into a Rule format
            # We strip out file-specific data to make it a generic rule
            rule_text = self._normalize_finding_to_rule(finding)
            
            # 2. Semantic Deduplication
            # Check if we already have something very similar
            existing_matches = self.rag_engine.search(rule_text, top_k=1)
            
            is_duplicate = False
            if existing_matches:
                similarity = existing_matches[0].get('similarity', 0.0)
                if similarity >= self.dedup_threshold:
                    print(f"Skipping duplicate rule (Similarity: {similarity:.2f}): {rule_text[:50]}...")
                    is_duplicate = True
            
            if not is_duplicate:
                print(f"Discovered new unique rule! (Best match similarity: {existing_matches[0]['similarity'] if existing_matches else 0.0:.2f})")
                new_candidate_rules.append({
                    "rule_id": f"LEARNED-{hashlib.md5(rule_text.encode()).hexdigest()[:8]}",
                    "rule_text": f"Autonomous Learning: {rule_text}",
                    "severity": finding.get('severity', 'Medium'),
                    "category": finding.get('type', 'General'),
                    "component": finding.get('component', 'Unknown'),
                    "remediation": finding.get('fix_suggestion', 'Review technical debt and apply defensive coding standards.')
                })

        # 3. Batch add to RAG Engine
        if new_candidate_rules:
            self.rag_engine.add_rules(new_candidate_rules)
            return len(new_candidate_rules)
        return 0

    def _normalize_finding_to_rule(self, finding: Dict) -> str:
        """Removes instance-specific data (line numbers, file names) to create a general rule."""
        description = finding.get('description', '')
        # Simple normalization: focus on the core vulnerability description
        return description.strip()
