import os
from dotenv import load_dotenv

# Ensure we load from backend/.env specifically and override any stale system variables
env_path = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), ".env")
load_dotenv(dotenv_path=env_path, override=True)

import uuid
from datetime import datetime
from typing import List, Optional
from fastapi import FastAPI, UploadFile, File, HTTPException, BackgroundTasks
from fastapi.middleware.cors import CORSMiddleware

from .services.storage import StorageService
from .services.processor import JarProcessor
from .services.rules import RuleEngine
from .services.ai_analyzer import AIAnalyzer
from .services.reporting import ReportGenerator
from .services.rag_engine import RAGEngine
from .services.learning_service import LearningService
from .services.github import GithubService
from .services.llm_service import LLMService
from .core.utils import get_safe_path
from pydantic import BaseModel

from slugify import slugify

app = FastAPI(title="MuleSoft Code Quality Agent")

# CORS configuration
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Initialize Services
storage = StorageService(base_path="data")
processor = JarProcessor(storage)

# RAG & Learning Infrastructure
rag_engine = RAGEngine(
    csv_path="app/data/mule_rules_master.csv", 
    index_path="app/data/vector_index.faiss"
)
try:
    rag_engine.initialize()
except Exception as e:
    print(f"Warning: RAG Engine failed to initialize: {e}")

# Best Practices RAG Engine (10,000+ rules)
best_practices_rag = RAGEngine(
    csv_path="app/data/mule_best_practices.csv",
    index_path="app/data/best_practices_index.faiss"
)
try:
    best_practices_rag.initialize()
except Exception as e:
    print(f"Warning: Best Practices RAG Engine failed to initialize: {e}")

learning_service = LearningService(rag_engine)
ai_analyzer = AIAnalyzer(rag_engine, learning_service)
reporter = ReportGenerator(storage.reports_path)
github_service = GithubService(storage)
llm_service = LLMService()

@app.get("/")
async def root():
    return {"message": "MuleSoft Code Quality Agent API is running"}

@app.post("/upload")
async def upload_jar(file: UploadFile = File(...)):
    if not (file.filename.endswith(".jar") or file.filename.endswith(".zip")):
        raise HTTPException(status_code=400, detail="Only .jar or .zip files are allowed")
    
    # Use application name from filename instead of UUID
    base_name = file.filename
    if base_name.lower().endswith(".jar"): base_name = base_name[:-4]
    elif base_name.lower().endswith(".zip"): base_name = base_name[:-4]
    
    scan_id = slugify(base_name)
    
    if not scan_id: 
        scan_id = str(uuid.uuid4())
    
    content = await file.read()
    
    ext = ".jar" if file.filename.lower().endswith(".jar") else ".zip"
    
    # CRITICAL: If an upload with a DIFFERENT extension exists for same scan_id, remove it
    other_ext = ".zip" if ext == ".jar" else ".jar"
    other_file = os.path.join(storage.base_path, "uploads", f"{scan_id}{other_ext}")
    if os.path.exists(other_file):
        os.remove(other_file)

    file_path = storage.save_file("uploads", f"{scan_id}{ext}", content)
    
    return {
        "scan_id": scan_id, 
        "filename": file.filename, 
        "status": "uploaded",
        "extension": ext
    }

async def run_analysis(scan_id: str, filename: str):
    """
    FAST scan phase: Only runs the Rule Engine (static analysis).
    AI/LLM analysis is now on-demand via /analyze-issue and /analyze-all-issues endpoints.
    """
    start_time = datetime.now()
    try:
        # Check if this is a GitHub project
        metadata = storage.get_metadata(scan_id)
        is_github = metadata and metadata.get("type") == "github"

        if not is_github:
            # 1. Extract File (Only for JAR/ZIP uploads)
            storage.cleanup_extraction(scan_id)
            ext = ".jar" if filename.lower().endswith(".jar") else ".zip"
            file_path = os.path.join(storage.uploads_path, f"{scan_id}{ext}")
            extracted_path = processor.extract(scan_id, file_path)
        else:
            # For GitHub, files are already in the target directory
            extracted_path = storage.get_extracted_path(scan_id)
            print(f"Scanning pre-cloned GitHub project: {scan_id}")
        
        # 2. Find files
        files_map = processor.find_files(scan_id)
        
        # 3. Read ALL project files for deep analysis
        files_content = {}
        all_rel_paths = []
        for file_list in files_map.values():
            if isinstance(file_list, list):
                all_rel_paths.extend(file_list)
            else:
                all_rel_paths.append(file_list)

        for rel_path in all_rel_paths:
            try:
                full_path = os.path.join(extracted_path, rel_path)
                with open(full_path, 'r', encoding='utf-8', errors='ignore') as f:
                    files_content[rel_path] = f.read()
            except Exception:
                pass

        # 4. Rule Engine Analysis (Static only)
        rule_engine = RuleEngine(extracted_path)
        issues = rule_engine.analyze(files_map)
        
        # 5. RAG / Vector DB Analysis (Local & Fast)
        issues = await ai_analyzer.enhance_analysis(files_content, issues)
        
        # 6. Calculate base metrics from all issues
        metrics = await ai_analyzer.estimate_metrics(issues)
        grade = ai_analyzer.calculate_grade(metrics)
        
        issues_count = {
            "high": len([i for i in issues if i.severity in ["High", "Critical"] and not getattr(i, "ignored", False)]),
            "medium": len([i for i in issues if i.severity in ["Medium", "Moderate", "Warning"] and not getattr(i, "ignored", False)]),
            "low": len([i for i in issues if i.severity == "Low" and not getattr(i, "ignored", False)]),
        }

        # Calculate duration
        scan_duration = (datetime.now() - start_time).total_seconds()
        
        # 6. Prepare Report Data — store file_contents so on-demand AI can use them later
        report_data = {
            "scan_id": scan_id,
            "project_name": filename.replace(".jar", "").replace(".zip", ""),
            "status": "completed",
            "grade": grade,
            "metrics": metrics,
            "issues": [i.model_dump() for i in issues],
            "issues_count": issues_count,
            "created_at": datetime.now().isoformat(),
            "scan_duration": round(scan_duration, 2),
            # Store file contents for on-demand AI analysis
            "files_content": files_content,
        }
        
        # 7. Save JSON and generate Markdown
        storage.save_report(scan_id, report_data)
        reporter.generate_markdown(scan_id, report_data)
        
        # 8. Continuous Learning (Incremental Knowledge Enhancement)
        new_rules_count = learning_service.learn_from_findings(report_data["issues"])
        print(f"Project Scan Complete (fast mode). System learned {new_rules_count} new insights.")
        
        # 9. Cleanup extraction
        try:
            processor.storage.cleanup_extraction(scan_id)
        except Exception as cleanup_err:
            print(f"Non-fatal cleanup error for {scan_id}: {cleanup_err}")
        
    except Exception as e:
        import traceback
        print(f"Error in analysis pipeline: {traceback.format_exc()}")
        error_report = {
            "scan_id": scan_id,
            "status": "failed",
            "error": str(e),
            "created_at": datetime.now().isoformat()
        }
        storage.save_report(scan_id, error_report)

@app.post("/analyze/{scan_id}")
async def analyze_project(scan_id: str, background_tasks: BackgroundTasks):
    # Check if file exists
    ext = ".jar"
    file_path = get_safe_path(os.path.join(storage.uploads_path, f"{scan_id}.jar"))
    if not os.path.exists(file_path):
        ext = ".zip"
        file_path = get_safe_path(os.path.join(storage.uploads_path, f"{scan_id}.zip"))
        
    if not os.path.exists(file_path):
        raise HTTPException(status_code=404, detail="File not found for this scan_id")
        
    # Clear old report so frontend polls correctly
    storage.save_report(scan_id, {"scan_id": scan_id, "status": "processing"})
    
    # Run analysis in background
    background_tasks.add_task(run_analysis, scan_id, f"{scan_id}{ext}")
    
    return {"scan_id": scan_id, "status": "processing"}

@app.get("/report/{scan_id}")
async def get_report(scan_id: str):
    report = storage.get_report(scan_id)
    if not report:
        raise HTTPException(status_code=404, detail="Report not found")
    
    # Run best practices compliance analysis dynamically
    from .services.best_practices_analyzer import BestPracticesAnalyzer
    try:
        analyzer = BestPracticesAnalyzer(report, best_practices_rag)
        report["best_practices"] = analyzer.analyze()
    except Exception as e:
        print(f"Error running best practices analysis: {e}")
        report["best_practices"] = []

    # Run properties comparison and code references check dynamically
    from .services.properties_analyzer import PropertiesAnalyzer
    try:
        prop_analyzer = PropertiesAnalyzer(report)
        report["properties_analysis"] = prop_analyzer.analyze()
    except Exception as e:
        print(f"Error running properties analysis: {e}")
        report["properties_analysis"] = {"files": [], "duplicates": [], "unresolved_references": []}
    
    # Don't send file_contents to frontend (too large for normal report display)
    report_for_client = {k: v for k, v in report.items() if k != "files_content"}
    return report_for_client

class UpdateReportIssuesRequest(BaseModel):
    issues: List[dict]

@app.post("/report/{scan_id}/issues")
async def update_report_issues(scan_id: str, request: UpdateReportIssuesRequest):
    report = storage.get_report(scan_id)
    if not report:
        raise HTTPException(status_code=404, detail="Report not found")
    
    from .models.analysis import Issue
    parsed_issues = []
    for issue_dict in request.issues:
        parsed_issues.append(Issue(**issue_dict))
    
    # Re-calculate metrics and grade excluding ignored issues
    active_issues = [i for i in parsed_issues if not i.ignored]
    metrics = await ai_analyzer.estimate_metrics(active_issues)
    grade = ai_analyzer.calculate_grade(metrics)
    
    # Re-calculate issues count
    issues_count = {
        "high": len([i for i in active_issues if i.severity in ["High", "Critical"]]),
        "medium": len([i for i in active_issues if i.severity in ["Medium", "Moderate", "Warning"]]),
        "low": len([i for i in active_issues if i.severity == "Low"]),
    }
    
    # Update report
    report["issues"] = [i.model_dump() for i in parsed_issues]
    report["metrics"] = metrics
    report["grade"] = grade
    report["issues_count"] = issues_count
    
    storage.save_report(scan_id, report)
    
    # Regenerate markdown report too
    try:
        reporter.generate_markdown(scan_id, report)
    except Exception as e:
        print(f"Error regenerating markdown for {scan_id}: {e}")
        
    # Analyze best practices compliance
    from .services.best_practices_analyzer import BestPracticesAnalyzer
    best_practices = []
    try:
        analyzer = BestPracticesAnalyzer(report, best_practices_rag)
        best_practices = analyzer.analyze()
    except Exception as e:
        print(f"Error executing best practices: {e}")

    # Analyze properties files
    from .services.properties_analyzer import PropertiesAnalyzer
    properties_analysis = {"files": [], "duplicates": [], "unresolved_references": []}
    try:
        prop_analyzer = PropertiesAnalyzer(report)
        properties_analysis = prop_analyzer.analyze()
    except Exception as e:
        print(f"Error executing properties analysis: {e}")

    return {
        "status": "success",
        "grade": grade,
        "metrics": metrics,
        "issues_count": issues_count,
        "best_practices": best_practices,
        "properties_analysis": properties_analysis
    }

# Ruleset Configurator Requests & Endpoints
class RuleCreateRequest(BaseModel):
    rule_text: str
    severity: str
    category: str
    component: str
    remediation: str

class AnalyzeFileWithRuleRequest(BaseModel):
    scan_id: str
    file_path: str
    rule_id: Optional[str] = None
    custom_rule: Optional[RuleCreateRequest] = None

@app.get("/rules")
async def get_rules(page: int = 1, size: int = 50, search: Optional[str] = None, category: Optional[str] = None):
    if rag_engine.rules_df is None:
        try:
            rag_engine.initialize()
        except Exception as e:
            raise HTTPException(status_code=500, detail=f"RAG Engine failed to initialize: {e}")
            
    df = rag_engine.rules_df
    
    if search:
        search_lower = search.lower()
        df = df[
            df['rule_text'].str.lower().str.contains(search_lower, na=False) |
            df['rule_id'].str.lower().str.contains(search_lower, na=False) |
            df['component'].str.lower().str.contains(search_lower, na=False)
        ]
        
    if category and category != 'All':
        category_lower = category.lower()
        df = df[df['category'].str.lower() == category_lower]
        
    total = len(df)
    start = (page - 1) * size
    end = start + size
    
    # Replace NaN or float representations with None for valid JSON serialization
    records_df = df.iloc[start:end].replace({float('nan'): None})
    records = records_df.to_dict(orient="records")
    
    return {
        "total": total,
        "page": page,
        "size": size,
        "rules": records
    }

@app.post("/rules")
async def create_custom_rule(request: RuleCreateRequest):
    rule_id = f"RULE-CUSTOM-{uuid.uuid4().hex[:8].upper()}"
    new_rule = {
        "rule_id": rule_id,
        "rule_text": request.rule_text,
        "severity": request.severity,
        "category": request.category,
        "component": request.component,
        "remediation": request.remediation
    }
    
    try:
        rag_engine.add_rules([new_rule])
        return new_rule
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to add custom rule to vector DB: {e}")

@app.get("/report/{scan_id}/files")
async def get_report_files(scan_id: str):
    report = storage.get_report(scan_id)
    if not report:
        raise HTTPException(status_code=404, detail="Report not found")
    files_content = report.get("files_content", {})
    return {"files": sorted(list(files_content.keys()))}

@app.post("/analyze-file-with-rule")
async def analyze_file_with_rule(request: AnalyzeFileWithRuleRequest):
    report = storage.get_report(request.scan_id)
    if not report:
        raise HTTPException(status_code=404, detail="Report not found")
        
    files_content = report.get("files_content", {})
    file_content = files_content.get(request.file_path, "")
    if not file_content:
        raise HTTPException(status_code=404, detail=f"File content not found for {request.file_path}")
        
    rule = None
    if request.rule_id:
        if rag_engine.rules_df is None:
            rag_engine.initialize()
        df = rag_engine.rules_df
        matched = df[df['rule_id'] == request.rule_id]
        if not matched.empty:
            rule = matched.iloc[0].to_dict()
        else:
            raise HTTPException(status_code=404, detail=f"Rule {request.rule_id} not found in Vector DB")
    elif request.custom_rule:
        rule = request.custom_rule.model_dump()
        rule["rule_id"] = "RULE-CUSTOM-TEMP"
    else:
        raise HTTPException(status_code=400, detail="Either rule_id or custom_rule must be provided")
        
    try:
        llm_service.set_model("claude")
        if not llm_service.enabled:
            llm_service.set_model("llama")
            
        result = await llm_service.analyze_file_with_rule(file_content, request.file_path, rule)
        return result
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"AI analysis failed: {str(e)}")

# ─────────────────────────────────────────────────────────────
# ON-DEMAND AI ENDPOINTS (new)
# ─────────────────────────────────────────────────────────────

class AnalyzeIssueRequest(BaseModel):
    scan_id: str
    issue_index: int
    model: str  # "llama" or "claude"
    issue_description: str
    file_path: str
    severity: str = "Medium"
    category: str = "General"

@app.post("/analyze-issue")
async def analyze_single_issue(request: AnalyzeIssueRequest):
    """
    On-demand AI fix suggestion for a single issue.
    Called when user clicks 'Ask AI' or 'Ask Llama' on an issue card.
    Enriches the LLM prompt with:
    - Extended code context (6000 chars)
    - Top 5 relevant rules from the Vector DB / RAG engine
    - Issue severity, category, and file path
    """
    if request.model not in ["llama", "claude"]:
        raise HTTPException(status_code=400, detail="Model must be 'llama' or 'claude'")
    
    # Load the report to get file_contents
    report = storage.get_report(request.scan_id)
    if not report:
        raise HTTPException(status_code=404, detail="Report not found")
    
    # Get the file content for context — up to 6000 chars for better analysis
    files_content = report.get("files_content", {})
    file_content = files_content.get(request.file_path, "")
    context = file_content[:6000] if file_content else "No code context available for this file."
    
    # Clean issue description to strip occurrences counts (e.g. "(2 occurrences at lines 10, 25)")
    import re
    clean_description = re.sub(r'\s*\(\d+\s+occurrences.*?\)', '', request.issue_description)
    
    # Query the RAG / Vector DB for relevant rules related to this issue
    rag_rules = []
    try:
        if rag_engine.index is not None:
            rag_results = rag_engine.search(clean_description, top_k=5)
            # Only use rules with decent similarity score
            rag_rules = [r for r in rag_results if r.get('similarity', 0) >= 0.35]
            print(f"RAG enrichment: {len(rag_rules)} relevant rules found for issue: {clean_description[:60]}")
    except Exception as rag_err:
        print(f"RAG query failed (non-fatal): {rag_err}")
    
    # Get issue metadata for better LLM context
    issues = report.get("issues", [])
    issue_data = issues[request.issue_index] if 0 <= request.issue_index < len(issues) else {}
    severity = issue_data.get("severity", "Medium")
    category = issue_data.get("category", "General")
    
    # Set model and call LLM
    llm_service.set_model(request.model)
    
    if not llm_service.enabled:
        raise HTTPException(
            status_code=503, 
            detail=f"LLM model '{request.model}' is not configured. Check your API keys."
        )
    
    try:
        fix_suggestion = await llm_service.generate_fix_suggestion(
            context, 
            clean_description,
            severity=severity,
            category=category,
            file_path=request.file_path,
            rag_rules=rag_rules
        )
        return {
            "model": request.model,
            "issue_index": request.issue_index,
            "fix_suggestion": fix_suggestion,
            "model_name": llm_service.model_name,
            "rag_rules_used": len(rag_rules)
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"AI analysis failed: {str(e)}")


class AnalyzeAllIssuesRequest(BaseModel):
    scan_id: str
    model: str = "claude"  # Default to claude for PDF export

@app.post("/analyze-all-issues")
async def analyze_all_issues(request: AnalyzeAllIssuesRequest):
    """
    Bulk AI fix suggestion for ALL issues in a report.
    Called only when user clicks 'Export PDF'.
    Returns all issues enriched with fix_suggestion from the chosen model.
    """
    if request.model not in ["llama", "claude"]:
        raise HTTPException(status_code=400, detail="Model must be 'llama' or 'claude'")
    
    report = storage.get_report(request.scan_id)
    if not report:
        raise HTTPException(status_code=404, detail="Report not found")
    
    issues = [i for i in report.get("issues", []) if not i.get("ignored", False)]
    files_content = report.get("files_content", {})
    
    # Set model
    llm_service.set_model(request.model)
    
    if not llm_service.enabled:
        # Return issues as-is without AI suggestions if LLM not available
        return {
            "issues": issues,
            "model": request.model,
            "ai_enabled": False,
            "warning": f"LLM model '{request.model}' is not configured. PDF will not contain AI suggestions."
        }
    
    import asyncio
    import copy
    
    enriched_issues = copy.deepcopy(issues)
    
    semaphore = asyncio.Semaphore(2)  # Limit concurrent LLM calls
    
    async def enrich_issue(idx: int, issue: dict):
        file_content = files_content.get(issue.get("file_path", ""), "")
        context = file_content[:6000] if file_content else "No code context available."
        
        # Query RAG for relevant rules
        rag_rules = []
        try:
            if rag_engine.index is not None:
                rag_results = rag_engine.search(issue.get("description", ""), top_k=5)
                rag_rules = [r for r in rag_results if r.get('similarity', 0) >= 0.35]
        except Exception:
            pass
        
        async with semaphore:
            try:
                fix = await llm_service.generate_fix_suggestion(
                    context, 
                    issue.get("description", ""),
                    severity=issue.get("severity", "Medium"),
                    category=issue.get("category", "General"),
                    file_path=issue.get("file_path", ""),
                    rag_rules=rag_rules
                )
                enriched_issues[idx]["fix_suggestion"] = fix
            except Exception as e:
                enriched_issues[idx]["fix_suggestion"] = f"AI analysis failed: {str(e)}"
    
    tasks = [enrich_issue(i, issue) for i, issue in enumerate(enriched_issues)]
    await asyncio.gather(*tasks)
    
    return {
        "issues": enriched_issues,
        "model": request.model,
        "model_name": llm_service.model_name,
        "ai_enabled": True,
        "total": len(enriched_issues)
    }


# ─────────────────────────────────────────────────────────────
# EXISTING ENDPOINTS (unchanged)
# ─────────────────────────────────────────────────────────────

class ChatRequest(BaseModel):
    message: str

@app.post("/chat/{scan_id}")
async def chat_with_report(scan_id: str, request: ChatRequest):
    report = storage.get_report(scan_id)
    if not report:
        raise HTTPException(status_code=404, detail="Report not found")
        
    answer = await llm_service.chat_about_report(report, request.message)
    return {"reply": answer}

@app.post("/github-scan")
async def github_scan(data: dict, background_tasks: BackgroundTasks):
    repo_url = data.get("url")
    token = data.get("token")
    branch = data.get("branch")
    if not repo_url:
        raise HTTPException(status_code=400, detail="Repository URL is required")
    
    try:
        # Clone the repo directly into the extraction folder (with optional token and branch)
        scan_id = github_service.clone_repo(repo_url, token=token, branch=branch)
        
        # Save metadata
        storage.save_metadata(scan_id, {
            "type": "github", 
            "url": repo_url,
            "project_name": repo_url.split("/")[-1]
        })
        
        # Clear old report so frontend polls correctly
        storage.save_report(scan_id, {"scan_id": scan_id, "status": "processing"})
        
        # Run analysis (using the already extracted path)
        background_tasks.add_task(run_analysis, scan_id, repo_url.split("/")[-1])
        
        return {"scan_id": scan_id, "status": "processing"}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/github-branches")
async def github_branches(data: dict):
    repo_url = data.get("url")
    token = data.get("token")
    if not repo_url:
        raise HTTPException(status_code=400, detail="Repository URL is required")
    
    try:
        branches = github_service.get_branches(repo_url, token=token)
        return {"branches": branches}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/llm-usage")
async def get_llm_usage():
    import csv
    csv_path = os.path.join(storage.base_path, "llm_usage.csv")
    if not os.path.exists(csv_path):
        return []
    
    usage_data = []
    try:
        with open(csv_path, "r", encoding="utf-8") as f:
            reader = csv.DictReader(f)
            for row in reader:
                # Convert token counts to ints for frontend
                for key in ["prompt_tokens", "completion_tokens", "total_tokens_used", "user_instruction_length"]:
                    if key in row and row[key].isdigit():
                        row[key] = int(row[key])
                usage_data.append(row)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to read usage data: {str(e)}")
        
    # Return reverse chronological (newest first)
    return list(reversed(usage_data))

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
