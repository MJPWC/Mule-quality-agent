from pydantic import BaseModel
from typing import List, Optional

class Issue(BaseModel):
    severity: str    # High, Medium, Low
    category: str    # Security, Reliability, Maintainability, Complexity, Duplication
    type: str        # Specific subtype (e.g., SOQL Injection, Hardcoded Secret)
    description: str
    file_path: str
    line_number: Optional[int] = None
    fix_suggestion: Optional[str] = None
    ignored: bool = False

class AnalysisResult(BaseModel):
    scan_id: str
    issues: List[Issue]
    metrics: dict
    grade: str
    created_at: str
    scan_duration: Optional[float] = None

def get_empty_metrics():
    return {
        "reliability": 100,
        "security": 100,
        "maintainability": 100,
        "complexity": 0,
        "duplications": 0
    }
