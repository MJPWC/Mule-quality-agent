import os
import asyncio
import hashlib
from typing import List, Dict
from ..models.analysis import Issue
from .rag_engine import RAGEngine
from .learning_service import LearningService
from .llm_service import LLMService

CHUNK_SIZE = 800      # Characters per chunk for RAG lookup
CHUNK_OVERLAP = 100   # Overlap to avoid missing context on boundaries
RAG_TOP_K = 10        # Rules to retrieve per chunk
RAG_THRESHOLD = 0.45  # Minimum similarity score to accept a rule

COMPONENT_SIGNATURES = {
    "Object Store Store": ["os:store", "object-store"],
    "Object Store Remove": ["os:remove", "object-store"],
    "Object Store Retrieve": ["os:retrieve", "object-store"],
    "Choice Router": ["<choice", "choice-router"],
    "HTTP Listener": ["http:listener", "http-listener"],
    "HTTP Request": ["http:request", "http-request"],
    "FTP: List": ["ftp:list", "<ftp:"],
    "Custom Policy": ["policy"],
    "Amazon S3: List Objects": ["s3:list", "s3"],
    "Transform Message (DWL)": ["ee:transform", "dwl", "%.dwl"],
    "Email: Send": ["email:send", "<email:"],
    "Secure Properties Config": ["secure-properties:config", "secure-properties"],
    "Scatter-Gather": ["scatter-gather"],
    "Salesforce Update": ["salesforce:update", "salesforce"],
    "Salesforce Create": ["salesforce:create", "salesforce"],
    "Salesforce Query": ["salesforce:query", "salesforce"],
    "JMS Publish": ["jms:publish", "jms"],
    "JMS Consume": ["jms:consume", "jms"],
    "Database Update": ["db:update", "db:"],
    "Database Select": ["db:select", "db:"],
    "Database Bulk Insert": ["db:bulk-insert", "db:"],
    "Batch Job": ["batch:job", "batch-job"],
    "Batch Step": ["batch:step", "batch-step"],
    "File Read": ["file:read", "<file:"],
    "File Write": ["file:write", "<file:"],
    "Flow Reference": ["flow-ref", "flow-reference"],
    "OAuth2 Provider": ["oauth"],
    "Kafka Producer": ["kafka:producer", "kafka"],
    "Kafka Consumer": ["kafka:consumer", "kafka"],
    "Azure: Service Bus": ["azure", "service-bus"],
    "Anypoint MQ Subscriber": ["anypoint-mq:subscriber", "anypoint-mq"],
    "Anypoint MQ Publisher": ["anypoint-mq:publisher", "anypoint-mq"],
    "Validation: Is Email": ["validation:is-email", "validation"],
    "Validation: Is IP": ["validation:is-ip", "validation"],
    "Logger": ["<logger"],
    "SFTP Write": ["sftp:write", "sftp"],
    "SFTP Read": ["sftp:read", "sftp"],
    "Global Error Handler": ["error-handler", "on-error"],
    "APIKit Router": ["apikit:router", "apikit"],
    "General": [""],
    "Unknown": [""]
}

def check_component_matches(component: str, chunk_text: str, file_path: str) -> bool:
    comp_lower = str(component).lower().strip()
    
    # General / Unknown component rules always apply
    if comp_lower in ["general", "unknown", ""]:
        return True
        
    chunk_lower = chunk_text.lower()
    
    # If it is a DWL file, component rules for XML components do not apply
    # except general ones or Transform Message (DWL)
    is_dwl_file = file_path.endswith('.dwl')
    if is_dwl_file:
        return "transform" in comp_lower or "dwl" in comp_lower
        
    # Check predefined signatures
    signatures = COMPONENT_SIGNATURES.get(component)
    if signatures:
        return any(sig in chunk_lower for sig in signatures)
        
    # Fallback: check if the component name itself is in the chunk
    parts = comp_lower.replace(":", " ").replace("(", " ").replace(")", " ").split()
    for part in parts:
        if len(part) > 2 and part in chunk_lower:
            return True
            
    return False

class AIAnalyzer:
    def __init__(self, rag_engine: RAGEngine, learning_service: LearningService, api_key: str = None):
        self.rag_engine = rag_engine
        self.learning_service = learning_service
        self.llm_service = LLMService(api_key=api_key)
        self.semantic_cache = {}  # Strategy 4: Semantic Caching

    def _chunk_text(self, text: str) -> List[str]:
        """Splits file content into overlapping chunks for thorough RAG coverage."""
        chunks = []
        start = 0
        while start < len(text):
            end = start + CHUNK_SIZE
            chunks.append(text[start:end])
            start += CHUNK_SIZE - CHUNK_OVERLAP
        return chunks if chunks else [text]

    async def enhance_analysis(self, files_content: Dict[str, str], current_issues: List[Issue]) -> List[Issue]:
        """
        Enhances existing issues using the RAG-based knowledge base.
        Performs deep chunked scanning of every file in the project.
        """
        # Ensure RAG index is loaded sequentially before parallel search tasks start to avoid race conditions
        if self.rag_engine.index is None:
            print("Pre-initializing RAG Engine index to avoid race conditions...")
            await asyncio.to_thread(self.rag_engine.initialize)

        enhanced_issues = list(current_issues)  # Keep static issues as-is (no scan-time LLM calls)
        seen_descriptions = set(i.description[:80] for i in enhanced_issues)

        # Smart File Filtering: Limit AI scan to High Value files
        allowed_extensions = {".xml", ".dwl", ".yaml", ".properties"}

        async def process_file(file_path: str, content: str) -> List[Issue]:
            file_issues = []
            norm_path = file_path.replace('\\', '/')
            
            # Exclude tests, target build directories, external exchange modules, and system configurations
            if "src/test/" in norm_path or "exchange_modules" in norm_path or "target/" in norm_path:
                return file_issues
            if norm_path.endswith('pom.xml') or "log4j2" in norm_path:
                return file_issues
                
            # Exclude non-matching file extensions
            if not any(file_path.endswith(ext) for ext in allowed_extensions):
                return file_issues
                
            # Exclude non-Mule XML files (Mule XML configurations must contain '<mule' tag)
            if file_path.endswith('.xml') and "<mule" not in content:
                return file_issues
                
            chunks = self._chunk_text(content)
            
            # Chunk Batching
            BATCH_SIZE = 20
            for i in range(0, len(chunks), BATCH_SIZE):
                batch_chunks = chunks[i:i+BATCH_SIZE]
                
                # Strategy 4: Semantic Caching Check
                uncached_chunks = []
                uncached_indices = []
                batch_results = [None] * len(batch_chunks)
                
                for idx, chunk in enumerate(batch_chunks):
                    chunk_hash = hashlib.md5(chunk.encode()).hexdigest()
                    if chunk_hash in self.semantic_cache:
                        batch_results[idx] = self.semantic_cache[chunk_hash]
                    else:
                        uncached_chunks.append(chunk)
                        uncached_indices.append(idx)
                        
                if uncached_chunks:
                    # Strategy 3: Asynchronous Parallelization (run CPU-bound search in thread pool)
                    matched_rules_batch = await asyncio.to_thread(
                        self.rag_engine.search_batch, uncached_chunks, RAG_TOP_K
                    )
                    
                    for idx, matched_rules in zip(uncached_indices, matched_rules_batch):
                        batch_results[idx] = matched_rules
                        # Update cache
                        chunk_hash = hashlib.md5(batch_chunks[idx].encode()).hexdigest()
                        self.semantic_cache[chunk_hash] = matched_rules
                
                for idx, matched_rules in enumerate(batch_results):
                    chunk_text = batch_chunks[idx]
                    candidate_rules = [r for r in matched_rules if r['similarity'] >= RAG_THRESHOLD]
                    if not candidate_rules:
                        continue
                        
                    for orig_rule in candidate_rules:
                        comp_name = orig_rule.get('component', 'General')
                        if not check_component_matches(comp_name, chunk_text, file_path):
                            continue

                        # Normalize category name
                        raw_cat = str(orig_rule.get('category', 'Reliability')).strip()
                        severity = orig_rule.get('severity', 'Medium')
                        rule_text = orig_rule.get('rule_text', '')
                        rule_text_lower = rule_text.lower()

                        # Dynamic keyword-based categorization for Performance, Error Handling, and Best Practices
                        if any(kw in rule_text_lower for kw in ["performance", "latency", "speed", "memory leak", "scalability", "thread starvation", "high availability", "concurrency", "blocking"]):
                            category = "Performance"
                        elif any(kw in rule_text_lower for kw in ["error", "exception", "retry", "reconnection", "failover", "catch", "handling", "fallback"]):
                            category = "Error Handling"
                        elif any(kw in rule_text_lower for kw in ["best practice", "standard", "guideline", "compliance", "naming convention", "recommendation"]) or raw_cat.lower() in ["best practices", "ai validated finding", "sql injection"]:
                            category = "Best Practices"
                        else:
                            # Map CSV categories to standard Code Quality Metrics
                            CAT_MAP = {
                                "security": "Security",
                                "reliability": "Reliability",
                                "maintainability": "Maintainability",
                                "complexity": "Complexity",
                                "duplication": "Duplication",
                                "code smell": "Maintainability",
                                "performance": "Performance",
                                "vulnerability": "Security",
                                "bug": "Reliability",
                                "error handling": "Error Handling",
                                "best practices": "Best Practices"
                            }
                            category = CAT_MAP.get(raw_cat.lower(), "Best Practices")
                        remediation = orig_rule.get('remediation', 'Follow architectural best practices.')

                        new_issue = Issue(
                            severity=severity,
                            category=category,
                            type="RAG Finding",
                            description=rule_text,
                            file_path=file_path,
                            fix_suggestion=f"Remediation Suggestion: {remediation}"
                        )
                        file_issues.append(new_issue)
            return file_issues

        # Strategy 3: Asynchronous Parallelization
        tasks = [process_file(file_path, content) for file_path, content in files_content.items()]
        results = await asyncio.gather(*tasks)

        for file_issues in results:
            for issue in file_issues:
                # Deduplicate by description prefix
                dedup_key = issue.description[:80]
                if dedup_key in seen_descriptions:
                    continue
                seen_descriptions.add(dedup_key)
                enhanced_issues.append(issue)

        # Group issues by (file_path, description) to consolidate duplicates in the same file
        grouped_issues = {}
        import re
        for issue in enhanced_issues:
            # Strip any existing occurrences counts to normalize the description
            clean_desc = re.sub(r'\s*\(\d+\s+occurrences.*?\)', '', issue.description)
            
            key = (issue.file_path, clean_desc)
            if key not in grouped_issues:
                grouped_issues[key] = {
                    "issue": issue,
                    "count": 1,
                    "line_numbers": [issue.line_number] if issue.line_number is not None else []
                }
            else:
                grouped_issues[key]["count"] += 1
                if issue.line_number is not None and issue.line_number not in grouped_issues[key]["line_numbers"]:
                    grouped_issues[key]["line_numbers"].append(issue.line_number)

        final_issues = []
        for (file_path, clean_desc), val in grouped_issues.items():
            issue = val["issue"]
            count = val["count"]
            lines = val["line_numbers"]
            
            issue.description = clean_desc
            if count > 1:
                if lines:
                    lines_str = ", ".join(map(str, sorted(lines)))
                    issue.description = f"{clean_desc} ({count} occurrences at lines {lines_str})"
                else:
                    issue.description = f"{clean_desc} ({count} occurrences)"
            final_issues.append(issue)

        return final_issues

    async def estimate_metrics(self, issues: List[Issue]) -> dict:
        """
        Calculate Health Scores (0 to 100).
        A score of 100 means 'Perfect Health' (0 issues). 
        Penalties reduce this score. E.g., a 35% penalty leaves a 65% Health Score.
        """
        def get_health_score(category_name: str) -> int:
            cat_issues = [i for i in issues if i.category.strip().lower() == category_name.lower()]
            # Penalties: Critical/High = -5%, Medium/Moderate/Warning = -2%, Low = -1%
            # Exclude ignored issues from penalties
            high  = sum(1 for i in cat_issues if i.severity in ["High", "Critical"] and not getattr(i, "ignored", False))
            med   = sum(1 for i in cat_issues if i.severity in ["Medium", "Moderate", "Warning"] and not getattr(i, "ignored", False))
            low   = sum(1 for i in cat_issues if i.severity == "Low" and not getattr(i, "ignored", False))
            
            penalty = (high * 5) + (med * 2) + (low * 1)
            # Health Score is what you've achieved (100 - penalty)
            health_score = max(0, 100 - penalty)
            return health_score

        return {
            # Standard Metrics
            "reliability":     get_health_score("Reliability"),
            "security":        get_health_score("Security"),
            "maintainability": get_health_score("Maintainability"),
            "performance":     get_health_score("Performance"),
            
            # Additional Code Health Metrics
            "complexity":      get_health_score("Complexity"),
            "duplications":    get_health_score("Duplication"),
            "best_practices":  get_health_score("Best Practices"),
            "error_handling":  get_health_score("Error Handling"),
            
            "test_coverage":   100  # Default to 100 if no issues found
        }

    def calculate_grade(self, metrics: dict) -> str:
        """Calculate overall grade (P/F). Strict gate: Fail if avg < 90% or Security < 85%."""
        core_metrics = [
            metrics["reliability"], 
            metrics["security"], 
            metrics["maintainability"],
            metrics["performance"],
            metrics["best_practices"],
            metrics["error_handling"]
        ]
        
        avg = sum(core_metrics) / len(core_metrics)
        security_score = metrics["security"]
        
        # Stricter Quality Gate
        if avg >= 90 and security_score >= 85:
            return "P"
        else:
            return "F"
