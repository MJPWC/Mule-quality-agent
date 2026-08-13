import os
import json
import asyncio
import logging
from datetime import datetime
from typing import List, Dict, Optional
from groq import Groq
import anthropic

# Configure logger
logger = logging.getLogger("LLMService")
if not logger.handlers:
    handler = logging.StreamHandler()
    formatter = logging.Formatter('%(asctime)s - %(name)s - %(levelname)s - %(message)s')
    handler.setFormatter(formatter)
    logger.addHandler(handler)
    logger.setLevel(logging.INFO)

class LLMService:
    """Centralized LLM service supporting both Groq (Llama) and Anthropic (Claude)."""
    
    def __init__(self, api_key: str = None):
        self.groq_api_key = api_key or os.getenv("GROQ_API_KEY")
        self.anthropic_api_key = os.getenv("ANTHROPIC_API_KEY")
        
        self.current_model_provider = "claude" # Default to claude
        
        self.groq_client = Groq(api_key=self.groq_api_key) if self.groq_api_key else None
        self.anthropic_client = anthropic.Anthropic(api_key=self.anthropic_api_key) if self.anthropic_api_key else None
        
        self.llama_model = "llama-3.3-70b-versatile"
        self.claude_model = "claude-haiku-4-5-20251001"
        
        # Semaphores for rate limiting
        self.groq_semaphore = asyncio.Semaphore(10)
        self.anthropic_semaphore = asyncio.Semaphore(2)  # Reduced to prevent 529 Overloaded

    def _log_execution(self, model_name: str, prompt: str, status: str, error_message: str = "", input_tokens: int = 0, output_tokens: int = 0):
        timestamp = datetime.utcnow().isoformat() + "Z"
        user_instruction_length = len(prompt)
        total_tokens_used = input_tokens + output_tokens
        
        log_data = {
            "timestamp": timestamp,
            "model_name": model_name,
            "status": status,
            "prompt_tokens": input_tokens,
            "completion_tokens": output_tokens,
            "total_tokens_used": total_tokens_used,
            "user_instruction_length": user_instruction_length,
            "error_message": error_message
        }
        logger.info(f"LLM Execution Log: {json.dumps(log_data)}")
        
        # Write to CSV
        csv_path = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), "data", "llm_usage.csv")
        file_exists = os.path.isfile(csv_path)
        
        try:
            # Ensure directory exists
            os.makedirs(os.path.dirname(csv_path), exist_ok=True)
            with open(csv_path, "a", encoding="utf-8") as f:
                if not file_exists:
                    f.write("timestamp,model_name,status,prompt_tokens,completion_tokens,total_tokens_used,user_instruction_length,error_message\n")
                
                # Sanitize error message to prevent CSV breaking
                safe_error = str(error_message).replace(",", " ").replace("\n", " ").replace("\"", "'")
                
                f.write(f"{timestamp},{model_name},{status},{input_tokens},{output_tokens},{total_tokens_used},{user_instruction_length},\"{safe_error}\"\n")
        except Exception as e:
            logger.error(f"Failed to write to LLM usage CSV: {e}")
        
    def set_model(self, model_provider: str):
        if model_provider in ["llama", "claude"]:
            self.current_model_provider = model_provider
            
    @property
    def enabled(self) -> bool:
        if self.current_model_provider == "llama":
            return bool(self.groq_client)
        if self.current_model_provider == "claude":
            return bool(self.anthropic_client)
        return False
        
    @property
    def model_name(self) -> str:
        return self.llama_model if self.current_model_provider == "llama" else self.claude_model

    async def validate_issues(self, code_chunk: str, candidate_rules: List[Dict]) -> List[Dict]:
        """POINT 1: Ask the LLM to validate which rules ACTUALLY apply."""
        if not self.enabled:
            return candidate_rules
        
        rules_text = "\n".join([f"- [{r['severity']}] {r['rule_text']}" for r in candidate_rules])
        
        prompt = f"""Code:
{code_chunk}
Rules:
{rules_text}
Task: Filter rules that apply to code.
Output: JSON array only. Format: [{{"rule_text": "...", "applies": bool, "reason": "...", "actual_severity": "..."}}]"""

        try:
            if self.current_model_provider == "llama":
                async with self.groq_semaphore:
                    chat_completion = await asyncio.to_thread(
                        self.groq_client.chat.completions.create,
                        messages=[{"role": "user", "content": prompt}],
                        model=self.llama_model,
                        response_format={"type": "json_object"}
                    )
                    raw_text = chat_completion.choices[0].message.content
                    self._log_execution(self.llama_model, prompt, "SUCCESS", "", chat_completion.usage.prompt_tokens, chat_completion.usage.completion_tokens)
            elif self.current_model_provider == "claude":
                async with self.anthropic_semaphore:
                    for attempt in range(4):
                        try:
                            message = await asyncio.to_thread(
                                self.anthropic_client.messages.create,
                                max_tokens=1024,
                                messages=[{"role": "user", "content": prompt}],
                                model=self.claude_model,
                                system="You are a JSON generating system. Return ONLY raw JSON without markdown formatting."
                            )
                            raw_text = message.content[0].text
                            self._log_execution(self.claude_model, prompt, "SUCCESS", "", message.usage.input_tokens, message.usage.output_tokens)
                            break
                        except Exception as e:
                            if "529" in str(e) and attempt < 3:
                                await asyncio.sleep(2 ** attempt + 1)
                            else:
                                raise
                    
            raw_text = raw_text.strip()
            if raw_text.startswith("```json"):
                raw_text = raw_text[7:-3]
            elif raw_text.startswith("```"):
                raw_text = raw_text[3:-3]
                
            validated = json.loads(raw_text)
            if isinstance(validated, dict):
                validated = list(validated.values())[0]
            
            return [r for r in validated if r.get("applies", False)]
        except Exception as e:
            self._log_execution(self.model_name, prompt, "FAILED", str(e))
            print(f"LLM validation failed ({self.current_model_provider}): {e}")
            return candidate_rules

    async def _generate_fix_with_llama(self, prompt: str, system_prompt: str = None) -> str:
        async with self.groq_semaphore:
            messages = []
            if system_prompt:
                messages.append({"role": "system", "content": system_prompt})
            messages.append({"role": "user", "content": prompt})
            chat_completion = await asyncio.to_thread(
                self.groq_client.chat.completions.create,
                messages=messages,
                model=self.llama_model,
                max_tokens=4096,
            )
            self._log_execution(self.llama_model, prompt, "SUCCESS", "", chat_completion.usage.prompt_tokens, chat_completion.usage.completion_tokens)
            return chat_completion.choices[0].message.content.strip()

    async def _generate_fix_with_claude(self, prompt: str, system_prompt: str = None) -> str:
        async with self.anthropic_semaphore:
            for attempt in range(4):
                try:
                    kwargs = {
                        "max_tokens": 4096,
                        "messages": [{"role": "user", "content": prompt}],
                        "model": self.claude_model,
                    }
                    if system_prompt:
                        kwargs["system"] = system_prompt
                    message = await asyncio.to_thread(
                        self.anthropic_client.messages.create,
                        **kwargs
                    )
                    self._log_execution(self.claude_model, prompt, "SUCCESS", "", message.usage.input_tokens, message.usage.output_tokens)
                    return message.content[0].text.strip()
                except Exception as e:
                    if "529" in str(e) and attempt < 3:
                        await asyncio.sleep(2 ** attempt + 1)
                    else:
                        raise

    async def generate_fix_suggestion(self, code_chunk: str, issue_description: str, severity: str = "Medium", category: str = "General", file_path: str = "", rag_rules: list = None) -> str:
        """POINT 2: Generate a context-specific, expert-level fix suggestion with corrected code."""
        if not self.enabled:
            return "Review the component configuration."
        
        # Build the RAG-augmented rules section
        rules_section = ""
        if rag_rules:
            rules_lines = [f"  - [{r.get('severity','Medium')}] {r.get('rule_text','')} — Remediation: {r.get('remediation', '')}" 
                          for r in rag_rules[:5]]
            rules_section = f"""

## Relevant Knowledge Base Rules (from Vector DB)
These MuleSoft best-practice rules are semantically related to this issue:
{chr(10).join(rules_lines)}"""

        system_prompt = """You are a Senior MuleSoft Architect and code security expert. 
You provide precise, concise code remediation.
Your response MUST be extremely brief. Do NOT write long paragraphs, introductions, or detailed analyses.
Provide:
- A brief 1-sentence description of the issue.
- A "BEFORE" code block showing the problematic pattern.
- An "AFTER" code block showing the corrected, production-safe implementation.
- A 1-2 sentence explanation of why the fix works.
Use valid Mule 4 XML or DataWeave 2.0 syntax as applicable."""

        prompt = f"""## Issue Detected
**Severity:** {severity}
**Category:** {category}
**File:** {file_path or 'Unknown'}
**Description:** {issue_description}

## Code Context
```
{code_chunk}
```
{rules_section}

## Task
Provide only:
1. **Problem Summary**: A 1-sentence summary of what is wrong.
2. **BEFORE (Original Code)**: Fenced code block of the problematic pattern.
3. **AFTER (Fixed Code)**: Fenced code block of the corrected, production-safe implementation.
4. **Why It Works**: 1-2 sentences explaining the fix."""

        try:
            if self.current_model_provider == "llama":
                try:
                    return await self._generate_fix_with_llama(prompt, system_prompt)
                except Exception as e:
                    self._log_execution(self.llama_model, prompt, "FAILED", str(e))
                    raise
            elif self.current_model_provider == "claude":
                try:
                    return await self._generate_fix_with_claude(prompt, system_prompt)
                except Exception as e:
                    self._log_execution(self.claude_model, prompt, "FAILED", str(e))
                    logger.warning(f"Claude failed, falling back to Llama for fix suggestion: {e}")
                    
                    if bool(self.groq_client):
                        try:
                            return await self._generate_fix_with_llama(prompt, system_prompt)
                        except Exception as fallback_e:
                            self._log_execution(self.llama_model, prompt, "FAILED", str(fallback_e))
                            raise fallback_e
                    else:
                        raise e
        except Exception as e:
            print(f"LLM fix generation failed: {e}")
            return "Review the component configuration."

    async def generate_executive_summary(self, report_data: dict) -> str:
        """POINT 3: Generate an intelligent executive summary for the report."""
        if not self.enabled:
            return ""
        
        issues_summary = [f"- [{i['severity']}] {i['category']}: {i['description'][:100]}" 
                          for i in report_data.get("issues", [])[:15]]
        
        prompt = f"""Project: {report_data.get('project_name')}
Grade: {report_data.get('grade')}
Issues:
{chr(10).join(issues_summary)}
Task: Write 3 short paragraphs. Show overall health + 3 action items."""

        try:
            if self.current_model_provider == "llama":
                async with self.groq_semaphore:
                    chat_completion = await asyncio.to_thread(
                        self.groq_client.chat.completions.create,
                        messages=[{"role": "user", "content": prompt}],
                        model=self.llama_model,
                    )
                    self._log_execution(self.llama_model, prompt, "SUCCESS", "", chat_completion.usage.prompt_tokens, chat_completion.usage.completion_tokens)
                    return chat_completion.choices[0].message.content.strip()
            elif self.current_model_provider == "claude":
                async with self.anthropic_semaphore:
                    for attempt in range(4):
                        try:
                            message = await asyncio.to_thread(
                                self.anthropic_client.messages.create,
                                max_tokens=1024,
                                messages=[{"role": "user", "content": prompt}],
                                model=self.claude_model,
                            )
                            self._log_execution(self.claude_model, prompt, "SUCCESS", "", message.usage.input_tokens, message.usage.output_tokens)
                            return message.content[0].text.strip()
                        except Exception as e:
                            if "529" in str(e) and attempt < 3:
                                await asyncio.sleep(2 ** attempt + 1)
                            else:
                                raise
        except Exception as e:
            self._log_execution(self.model_name, prompt, "FAILED", str(e))
            return ""

    async def chat_about_report(self, report_data: dict, user_question: str) -> str:
        """POINT 4: Interactive Q&A endpoint."""
        if not self.enabled:
            return "LLM is not enabled."
        
        prompt = f"""Report Grade: {report_data.get('grade')}
Top Issues: {[i['description'][:50] for i in report_data.get('issues', [])[:5]]}
Q: {user_question}
A:"""

        try:
            if self.current_model_provider == "llama":
                async with self.groq_semaphore:
                    chat_completion = await asyncio.to_thread(
                        self.groq_client.chat.completions.create,
                        messages=[{"role": "user", "content": prompt}],
                        model=self.llama_model,
                    )
                    self._log_execution(self.llama_model, prompt, "SUCCESS", "", chat_completion.usage.prompt_tokens, chat_completion.usage.completion_tokens)
                    return chat_completion.choices[0].message.content.strip()
            elif self.current_model_provider == "claude":
                async with self.anthropic_semaphore:
                    for attempt in range(4):
                        try:
                            message = await asyncio.to_thread(
                                self.anthropic_client.messages.create,
                                max_tokens=1024,
                                messages=[{"role": "user", "content": prompt}],
                                model=self.claude_model,
                            )
                            self._log_execution(self.claude_model, prompt, "SUCCESS", "", message.usage.input_tokens, message.usage.output_tokens)
                            return message.content[0].text.strip()
                        except Exception as e:
                            if "529" in str(e) and attempt < 3:
                                await asyncio.sleep(2 ** attempt + 1)
                            else:
                                raise
        except Exception as e:
            self._log_execution(self.model_name, prompt, "FAILED", str(e))
            return f"Error: {str(e)}"

    async def analyze_file_with_rule(self, file_content: str, file_path: str, rule: dict) -> dict:
        """Use LLM to check if a single file violates a specific rule."""
        if not self.enabled:
            return {"violates": False, "issues": [], "error": "LLM is not enabled."}

        prompt = f"""You are an expert MuleSoft Code Quality Auditor.
Evaluate the file '{file_path}' against the following rule:

Rule ID: {rule.get('rule_id', 'N/A')}
Rule Description: {rule.get('rule_text', '')}
Severity: {rule.get('severity', 'Medium')}
Category: {rule.get('category', 'Best Practices')}
Component: {rule.get('component', 'General')}
Remediation Guideline: {rule.get('remediation', '')}

File Content:
```
{file_content[:15000]}
```

Task:
Determine if the code in the file violates this specific rule. 
If it does violate the rule, provide a list of issues found. For each issue, specify:
1. "description": A concise, clear description of the violation found in the code, explaining exactly how it violates the rule.
2. "line_number": The exact line number in the file where the violation starts (as an integer). If not clear, estimate or use null.
3. "fix_suggestion": A clear, expert code fix suggestion or step-by-step recommendation showing how to correct the code to comply with the rule (use markdown and code blocks if needed).

Your output MUST be a valid JSON object only. Do NOT wrap it in any Markdown formatting (no ```json, etc.), just raw JSON text.
JSON Schema:
{{
  "violates": true/false,
  "issues": [
    {{
      "description": "...",
      "line_number": null or integer,
      "fix_suggestion": "..."
    }}
  ]
}}
"""

        try:
            if self.current_model_provider == "llama":
                async with self.groq_semaphore:
                    chat_completion = await asyncio.to_thread(
                        self.groq_client.chat.completions.create,
                        messages=[{"role": "user", "content": prompt}],
                        model=self.llama_model,
                        response_format={"type": "json_object"}
                    )
                    raw_text = chat_completion.choices[0].message.content
                    self._log_execution(self.llama_model, prompt, "SUCCESS", "", chat_completion.usage.prompt_tokens, chat_completion.usage.completion_tokens)
            elif self.current_model_provider == "claude":
                async with self.anthropic_semaphore:
                    for attempt in range(4):
                        try:
                            message = await asyncio.to_thread(
                                self.anthropic_client.messages.create,
                                max_tokens=2048,
                                messages=[{"role": "user", "content": prompt}],
                                model=self.claude_model,
                                system="You are a JSON generating system. Return ONLY raw JSON without markdown formatting."
                            )
                            raw_text = message.content[0].text
                            self._log_execution(self.claude_model, prompt, "SUCCESS", "", message.usage.input_tokens, message.usage.output_tokens)
                            break
                        except Exception as e:
                            if "529" in str(e) and attempt < 3:
                                await asyncio.sleep(2 ** attempt + 1)
                            else:
                                raise
                    
            raw_text = raw_text.strip()
            if raw_text.startswith("```json"):
                raw_text = raw_text[7:-3]
            elif raw_text.startswith("```"):
                raw_text = raw_text[3:-3]
                
            validated = json.loads(raw_text.strip())
            return validated
        except Exception as e:
            self._log_execution(self.model_name, prompt, "FAILED", str(e))
            print(f"LLM rule analysis failed ({self.current_model_provider}): {e}")
            return {"violates": False, "issues": [], "error": str(e)}
