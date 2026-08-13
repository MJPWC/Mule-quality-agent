import os
import re
import lxml.etree as ET
from typing import List, Dict
from .rag_engine import RAGEngine

class BestPracticesAnalyzer:
    def __init__(self, report: dict, rag_engine: RAGEngine = None):
        self.report = report
        self.files_content = report.get("files_content", {})
        self.issues = report.get("issues", [])
        self.active_issues = [i for i in self.issues if not i.get("ignored", False)]
        self.rag_engine = rag_engine
        
        # If no RAG engine is passed, instantiate a local one
        if self.rag_engine is None:
            self.rag_engine = RAGEngine(
                csv_path="app/data/mule_best_practices.csv",
                index_path="app/data/best_practices_index.faiss"
            )
            # Make sure it's initialized
            if not os.path.exists(self.rag_engine.index_path):
                self.rag_engine.initialize()

    def analyze(self) -> List[dict]:
        results = [
            self._check_credentials_externalization(),
            self._check_secure_properties_usage(),
            self._check_global_error_handling(),
            self._check_dwl_injection_prevention(),
            self._check_log_masking_configuration(),
            self._check_outbound_reconnection(),
            self._check_apikit_compliance(),
            self._check_api_autodiscovery_integration(),
            self._check_tls_context_enforcement(),
            self._check_input_validation_enforcement(),
            self._check_munit_coverage(),
            self._check_env_properties(),
            self._check_dwl_standards(),
            self._check_choice_otherwise(),
            self._check_logger_categories()
        ]
        return results

    def _extract_achieved_elements(self, xpaths: List[str]) -> List[dict]:
        snippets = []
        for file_path, content in self.files_content.items():
            if not file_path.endswith(".xml"):
                continue
            try:
                import io
                root = ET.parse(io.BytesIO(content.encode('utf-8'))).getroot()
                namespaces = {k: v for k, v in root.nsmap.items() if k is not None}
                for xpath in xpaths:
                    elems = root.xpath(xpath, namespaces=namespaces)
                    for elem in elems:
                        code_str = ET.tostring(elem, encoding='utf-8', pretty_print=True).decode('utf-8')
                        snippets.append({
                            "file_path": file_path,
                            "code": code_str.strip()
                        })
            except Exception:
                pass
        return snippets

    def _check_credentials_externalization(self) -> dict:
        violating = []
        for issue in self.active_issues:
            desc = issue.get("description", "").lower()
            if issue.get("type") == "Insecure Config" or "hardcoded secret" in desc or "hardcoded password" in desc:
                violating.append(issue.get("file_path"))
        
        violating = sorted(list(set(violating)))
        xml_files = [f for f in self.files_content.keys() if f.endswith(".xml")]
        
        if not xml_files:
            return {
                "id": "BP-00001",
                "name": "Credentials Externalization",
                "description": "Avoid hardcoded passwords, credentials, and environment-specific keys. Use property placeholders like ${secure::db.password}.",
                "status": "Not Applicable",
                "severity": "High",
                "details": "No XML configuration files found in the project.",
                "violating_files": [],
                "achieved_snippets": []
            }
            
        if violating:
            return {
                "id": "BP-00001",
                "name": "Credentials Externalization",
                "description": "Avoid hardcoded passwords, credentials, and environment-specific keys. Use property placeholders like ${secure::db.password}.",
                "status": "Failed",
                "severity": "High",
                "details": f"Found {len(violating)} file(s) with potential hardcoded passwords or secrets in attributes.",
                "violating_files": violating,
                "achieved_snippets": []
            }
        else:
            configs = self._extract_achieved_elements(["//*[local-name()='config' or local-name()='connection']"])
            achieved_snippets = []
            for c in configs:
                if "${" in c["code"] and "password" not in c["code"].lower():
                    achieved_snippets.append(c)
            return {
                "id": "BP-00001",
                "name": "Credentials Externalization",
                "description": "Avoid hardcoded passwords, credentials, and environment-specific keys. Use property placeholders like ${secure::db.password}.",
                "status": "Achieved",
                "severity": "High",
                "details": "All analyzed config files externalize credentials using property placeholders correctly.",
                "violating_files": [],
                "achieved_snippets": achieved_snippets[:3]
            }

    def _check_secure_properties_usage(self) -> dict:
        has_secure_properties = False
        for content in self.files_content.values():
            if "<secure-properties:config" in content:
                has_secure_properties = True
                break
                
        xml_files = [f for f in self.files_content.keys() if f.endswith(".xml")]
        if not xml_files:
            return {
                "id": "BP-00002",
                "name": "Secure Configuration Properties",
                "description": "Encrypt sensitive passwords and API keys using MuleSoft's Secure Properties configuration tool.",
                "status": "Not Applicable",
                "severity": "High",
                "details": "No XML configuration files found in the project.",
                "violating_files": [],
                "achieved_snippets": []
            }

        achieved_snippets = self._extract_achieved_elements(["//*[local-name()='config' and contains(namespace-uri(), 'secure-properties')]"])

        if has_secure_properties:
            return {
                "id": "BP-00002",
                "name": "Secure Configuration Properties",
                "description": "Encrypt sensitive passwords and API keys using MuleSoft's Secure Properties configuration tool.",
                "status": "Achieved",
                "severity": "High",
                "details": "Secure Properties configuration is defined in the application.",
                "violating_files": [],
                "achieved_snippets": achieved_snippets
            }
            
        has_credentials_issues = False
        violating_files = []
        for issue in self.active_issues:
            desc = issue.get("description", "").lower()
            if "hardcoded secret" in desc or "hardcoded password" in desc or issue.get("type") == "Insecure Config":
                has_credentials_issues = True
                violating_files.append(issue.get("file_path"))
                
        violating_files = sorted(list(set(violating_files)))
        
        if has_credentials_issues:
            return {
                "id": "BP-00002",
                "name": "Secure Configuration Properties",
                "description": "Encrypt sensitive passwords and API keys using MuleSoft's Secure Properties configuration tool.",
                "status": "Failed",
                "severity": "High",
                "details": "Credentials are present in configuration but Secure Properties configuration is not defined to encrypt them.",
                "violating_files": violating_files,
                "achieved_snippets": []
            }
        else:
            return {
                "id": "BP-00002",
                "name": "Secure Configuration Properties",
                "description": "Encrypt sensitive passwords and API keys using MuleSoft's Secure Properties configuration tool.",
                "status": "Achieved",
                "severity": "High",
                "details": "No plain-text credentials found. Secure properties config not required, but recommended for production deployment.",
                "violating_files": [],
                "achieved_snippets": achieved_snippets
            }

    def _check_global_error_handling(self) -> dict:
        has_error_handler = False
        xml_files = [f for f in self.files_content.keys() if f.endswith(".xml")]
        
        for file_path, content in self.files_content.items():
            if not file_path.endswith(".xml"):
                continue
            if "<error-handler" in content or "<on-error-" in content:
                has_error_handler = True
                break
                
        if not xml_files:
            return {
                "id": "BP-00003",
                "name": "Global Error Handling Strategy",
                "description": "Define a global error handler to intercept flow exceptions and return consistent error payloads.",
                "status": "Not Applicable",
                "severity": "Critical",
                "details": "No Mule XML configuration files found in the project.",
                "violating_files": [],
                "achieved_snippets": []
            }
            
        achieved_snippets = self._extract_achieved_elements(["//*[local-name()='error-handler']"])
        if not achieved_snippets:
            # fallback to extract on-error elements if global block is not explicitly named
            achieved_snippets = self._extract_achieved_elements(["//*[contains(local-name(), 'on-error-')]"])[:2]

        if has_error_handler:
            return {
                "id": "BP-00003",
                "name": "Global Error Handling Strategy",
                "description": "Define a global error handler to intercept flow exceptions and return consistent error payloads.",
                "status": "Achieved",
                "severity": "Critical",
                "details": "Found error handling strategy configured in XML files.",
                "violating_files": [],
                "achieved_snippets": achieved_snippets
            }
        else:
            return {
                "id": "BP-00003",
                "name": "Global Error Handling Strategy",
                "description": "Define a global error handler to intercept flow exceptions and return consistent error payloads.",
                "status": "Failed",
                "severity": "Critical",
                "details": "No global error handler configuration or flow error handler blocks were detected in the XML source files.",
                "violating_files": xml_files,
                "achieved_snippets": []
            }

    def _check_dwl_injection_prevention(self) -> dict:
        violating = []
        for issue in self.active_issues:
            if issue.get("type") == "SQL Injection" or "sql/soql injection" in issue.get("description", "").lower():
                violating.append(issue.get("file_path"))
                
        violating = sorted(list(set(violating)))
        
        has_db_queries = False
        for content in self.files_content.values():
            content_upper = content.upper()
            if "SELECT " in content_upper or "INSERT " in content_upper or "db:select" in content or "db:update" in content:
                has_db_queries = True
                break
                
        if violating:
            return {
                "id": "BP-00004",
                "name": "SQL/SOQL Injection Prevention",
                "description": "Avoid string concatenation in DataWeave when building database or Salesforce queries. Use parameterized queries.",
                "status": "Failed",
                "severity": "Critical",
                "details": "Found potential SQL/SOQL injection patterns due to string concatenation in DataWeave statements.",
                "violating_files": violating,
                "achieved_snippets": []
            }
            
        if not has_db_queries:
            return {
                "id": "BP-00004",
                "name": "SQL/SOQL Injection Prevention",
                "description": "Avoid string concatenation in DataWeave when building database or Salesforce queries. Use parameterized queries.",
                "status": "Not Applicable",
                "severity": "Critical",
                "details": "No database or SOQL query elements detected in the codebase.",
                "violating_files": [],
                "achieved_snippets": []
            }
            
        configs = self._extract_achieved_elements(["//*[local-name()='select' or local-name()='query' or local-name()='update']"])
        achieved_snippets = []
        for c in configs:
            if ("input-parameters" in c["code"] or "parameter" in c["code"]) and c["file_path"] not in violating:
                achieved_snippets.append(c)

        return {
            "id": "BP-00004",
            "name": "SQL/SOQL Injection Prevention",
            "description": "Avoid string concatenation in DataWeave when building database or Salesforce queries. Use parameterized queries.",
            "status": "Achieved",
            "severity": "Critical",
            "details": "No string concatenation injection risks found. Queries are parameterized or bound.",
            "violating_files": [],
            "achieved_snippets": achieved_snippets[:3]
        }

    def _check_log_masking_configuration(self) -> dict:
        log4j_found = False
        has_masking = False
        achieved_snippets = []
        for file_path, content in self.files_content.items():
            if file_path.endswith("log4j2.xml"):
                log4j_found = True
                if "mask" in content.lower() or "replace" in content.lower():
                    has_masking = True
                
                try:
                    import io
                    root = ET.parse(io.BytesIO(content.encode('utf-8'))).getroot()
                    layouts = root.xpath("//PatternLayout")
                    for l in layouts:
                        achieved_snippets.append({
                            "file_path": file_path,
                            "code": ET.tostring(l, encoding='utf-8', pretty_print=True).decode('utf-8').strip()
                        })
                except Exception:
                    pass
                break
                
        violating = []
        for issue in self.active_issues:
            if "log masking" in issue.get("description", "").lower() or "masking" in issue.get("description", "").lower():
                violating.append(issue.get("file_path"))
                
        violating = sorted(list(set(violating)))
        
        if violating:
            return {
                "id": "BP-00005",
                "name": "PII Log Masking",
                "description": "Configure log masking or filter sensitive attributes in loggers to comply with security standards.",
                "status": "Failed",
                "severity": "Medium",
                "details": "Loggers may print sensitive data. Masking is not configured for connectors.",
                "violating_files": violating,
                "achieved_snippets": []
            }
            
        if log4j_found:
            details = "log4j2.xml configuration file exists. "
            if has_masking:
                details += "Custom log masking or replacement layout is defined."
                status = "Achieved"
            else:
                details += "However, no masking filters or patterns were found in the logging layouts."
                status = "Failed"
            return {
                "id": "BP-00005",
                "name": "PII Log Masking",
                "description": "Configure log masking or filter sensitive attributes in loggers to comply with security standards.",
                "status": status,
                "severity": "Medium",
                "details": details,
                "violating_files": [] if status == "Achieved" else ["log4j2.xml"],
                "achieved_snippets": achieved_snippets if status == "Achieved" else []
            }
            
        return {
            "id": "BP-00005",
            "name": "PII Log Masking",
            "description": "Configure log masking or filter sensitive attributes in loggers to comply with security standards.",
            "status": "Failed",
            "severity": "Medium",
            "details": "log4j2.xml configuration file was not found in the project sources.",
            "violating_files": [],
            "achieved_snippets": []
        }

    def _check_outbound_reconnection(self) -> dict:
        connectors_regex = re.compile(r'<(http:request-config|db:config|salesforce:sfdc-config|sftp:config|jms:config)\b[^>]*name="([^"]+)"', re.IGNORECASE)
        
        violating_files = []
        checked_count = 0
        violations_count = 0
        
        for file_path, content in self.files_content.items():
            if not file_path.endswith(".xml"):
                continue
                
            try:
                import io
                root = ET.parse(io.BytesIO(content.encode('utf-8'))).getroot()
                namespaces = {k: v for k, v in root.nsmap.items() if k is not None}
                outbound_configs = []
                for ns_prefix, ns_uri in namespaces.items():
                    if any(c in ns_prefix for c in ["http", "db", "salesforce", "sftp", "jms"]):
                        xpath_query = f"//*[local-name()='config' and namespace-uri()='{ns_uri}']"
                        outbound_configs.extend(root.xpath(xpath_query, namespaces=namespaces))
                
                for config in outbound_configs:
                    name = config.get("name")
                    reconnect_elements = config.xpath(".//*[local-name()='reconnection' or local-name()='reconnect' or local-name()='reconnect-forever']")
                    checked_count += 1
                    if not reconnect_elements:
                        violations_count += 1
                        violating_files.append(f"{file_path} (Connector: {name or config.tag})")
            except Exception:
                for match in connectors_regex.finditer(content):
                    checked_count += 1
                    tag_start = match.start()
                    block_context = content[tag_start:tag_start+1500]
                    if "<reconnect" not in block_context and "<reconnection" not in block_context:
                        violations_count += 1
                        violating_files.append(f"{file_path} (Connector: {match.group(2)})")

        violating_files = sorted(list(set(violating_files)))
        
        if checked_count == 0:
            return {
                "id": "BP-00006",
                "name": "Outbound Reconnection Strategies",
                "description": "Configure reconnection strategies explicitly on outbound connectors (HTTP, DB, Salesforce, JMS, SFTP) to manage transient failures.",
                "status": "Not Applicable",
                "severity": "Medium",
                "details": "No outbound connector configuration tags were detected in the XML source files.",
                "violating_files": [],
                "achieved_snippets": []
            }
            
        achieved_snippets = self._extract_achieved_elements(["//*[local-name()='reconnection' or local-name()='reconnect' or local-name()='reconnect-forever']"])

        if violations_count > 0:
            return {
                "id": "BP-00006",
                "name": "Outbound Reconnection Strategies",
                "description": "Configure reconnection strategies explicitly on outbound connectors (HTTP, DB, Salesforce, JMS, SFTP) to manage transient failures.",
                "status": "Failed",
                "severity": "Medium",
                "details": f"Found {violations_count} outbound connector configuration(s) missing reconnection strategies.",
                "violating_files": violating_files,
                "achieved_snippets": []
            }
        else:
            return {
                "id": "BP-00006",
                "name": "Outbound Reconnection Strategies",
                "description": "Configure reconnection strategies explicitly on outbound connectors (HTTP, DB, Salesforce, JMS, SFTP) to manage transient failures.",
                "status": "Achieved",
                "severity": "Medium",
                "details": f"All {checked_count} outbound connector configuration(s) have explicit reconnection strategies defined.",
                "violating_files": [],
                "achieved_snippets": achieved_snippets[:3]
            }

    def _check_apikit_compliance(self) -> dict:
        has_apikit = False
        has_http_listener = False
        
        for content in self.files_content.values():
            if "<apikit:router" in content:
                has_apikit = True
            if "<http:listener" in content:
                has_http_listener = True
                
        has_api_definition = False
        for path in self.files_content.keys():
            if path.endswith(".raml") or "api/" in path or "api.yaml" in path:
                has_api_definition = True
                break
                
        achieved_snippets = self._extract_achieved_elements(["//*[local-name()='router' and contains(namespace-uri(), 'apikit')]"])

        if has_apikit:
            return {
                "id": "BP-00007",
                "name": "APIKit Router Compliance",
                "description": "Use APIKit Router to implement APIs, ensuring requests are automatically routed and validated against contracts.",
                "status": "Achieved",
                "severity": "Medium",
                "details": "APIKit Router config was found and is used for inbound request handling.",
                "violating_files": [],
                "achieved_snippets": achieved_snippets
            }
            
        if has_http_listener and has_api_definition:
            xml_files = [f for f in self.files_content.keys() if f.endswith(".xml")]
            return {
                "id": "BP-00007",
                "name": "APIKit Router Compliance",
                "description": "Use APIKit Router to implement APIs, ensuring requests are automatically routed and validated against contracts.",
                "status": "Failed",
                "severity": "Medium",
                "details": "API specifications exist but APIKit Router is not defined in flow configurations to enforce contract validation.",
                "violating_files": xml_files,
                "achieved_snippets": []
            }
            
        return {
            "id": "BP-00007",
            "name": "APIKit Router Compliance",
            "description": "Use APIKit Router to implement APIs, ensuring requests are automatically routed and validated against contracts.",
            "status": "Not Applicable",
            "severity": "Medium",
            "details": "No API contract definitions or standard HTTP listeners requiring APIKit validation were found.",
            "violating_files": [],
            "achieved_snippets": []
        }

    def _check_api_autodiscovery_integration(self) -> dict:
        xml_files = [f for f in self.files_content.keys() if f.endswith(".xml")]
        if not xml_files:
            return {
                "id": "BP-00008",
                "name": "API Autodiscovery Integration",
                "description": "Enforce API Manager gateway policy control by configuring autodiscovery elements in XML.",
                "status": "Not Applicable",
                "severity": "Critical",
                "details": "No Mule XML configuration files found in the project.",
                "violating_files": [],
                "achieved_snippets": []
            }
            
        has_autodiscovery = False
        for content in self.files_content.values():
            if "<api-gateway:autodiscovery" in content:
                has_autodiscovery = True
                break
                
        achieved_snippets = self._extract_achieved_elements(["//*[local-name()='autodiscovery']"])
        
        if has_autodiscovery:
            return {
                "id": "BP-00008",
                "name": "API Autodiscovery Integration",
                "description": "Enforce API Manager gateway policy control by configuring autodiscovery elements in XML.",
                "status": "Achieved",
                "severity": "Critical",
                "details": "API Autodiscovery is configured to link application flows to API Manager.",
                "violating_files": [],
                "achieved_snippets": achieved_snippets
            }
        else:
            has_api = any("<apikit:router" in c for c in self.files_content.values())
            return {
                "id": "BP-00008",
                "name": "API Autodiscovery Integration",
                "description": "Enforce API Manager gateway policy control by configuring autodiscovery elements in XML.",
                "status": "Failed" if has_api else "Achieved",
                "details": "No <api-gateway:autodiscovery> elements were found in the flow configurations to enable API Manager governance." if has_api else "No active APIs requiring Autodiscovery policies were found.",
                "violating_files": xml_files if has_api else [],
                "achieved_snippets": []
            }

    def _check_tls_context_enforcement(self) -> dict:
        xml_files = [f for f in self.files_content.keys() if f.endswith(".xml")]
        if not xml_files:
            return {
                "id": "BP-00009",
                "name": "HTTPS/TLS Context Enforcement",
                "description": "Enforce secure HTTPS/TLS transport protocols on listeners and outbound requests.",
                "status": "Not Applicable",
                "severity": "High",
                "details": "No Mule XML configuration files found in the project.",
                "violating_files": [],
                "achieved_snippets": []
            }
            
        has_http_listener = False
        has_http_request = False
        for content in self.files_content.values():
            if "<http:listener-config" in content or "<http:listener " in content:
                has_http_listener = True
            if "<http:request-config" in content or "<http:request " in content:
                has_http_request = True
                
        if not (has_http_listener or has_http_request):
            return {
                "id": "BP-00009",
                "name": "HTTPS/TLS Context Enforcement",
                "description": "Enforce secure HTTPS/TLS transport protocols on listeners and outbound requests.",
                "status": "Not Applicable",
                "severity": "High",
                "details": "No HTTP listener or request configuration found in flows.",
                "violating_files": [],
                "achieved_snippets": []
            }
            
        violating = []
        for file_path, content in self.files_content.items():
            if not file_path.endswith(".xml"):
                continue
            
            try:
                import io
                root = ET.parse(io.BytesIO(content.encode('utf-8'))).getroot()
                namespaces = {k: v for k, v in root.nsmap.items() if k is not None}
                conns = root.xpath("//*[local-name()='listener-connection' or local-name()='request-connection']")
                for conn in conns:
                    protocol = conn.get("protocol", "HTTP")
                    tls_ctx = conn.get("tlsContext")
                    if protocol.upper() != "HTTPS" or not tls_ctx:
                        parent = conn.getparent()
                        config_name = parent.get("name", parent.tag) if parent is not None else conn.tag
                        violating.append(f"{file_path} ({config_name})")
            except Exception:
                if "protocol=\"HTTP\"" in content or ("protocol=\"HTTPS\"" in content and "tlsContext" not in content):
                    violating.append(file_path)
                    
        violating = sorted(list(set(violating)))
        achieved_snippets = self._extract_achieved_elements(["//*[local-name()='context' and contains(namespace-uri(), 'tls')]"])
        
        if not achieved_snippets and (has_http_listener or has_http_request):
            return {
                "id": "BP-00009",
                "name": "HTTPS/TLS Context Enforcement",
                "description": "Enforce secure HTTPS/TLS transport protocols on listeners and outbound requests.",
                "status": "Failed",
                "severity": "High",
                "details": "No secure TLS contexts are defined in the flow configuration.",
                "violating_files": xml_files[:1],
                "achieved_snippets": []
            }
            
        if violating:
            return {
                "id": "BP-00009",
                "name": "HTTPS/TLS Context Enforcement",
                "description": "Enforce secure HTTPS/TLS transport protocols on listeners and outbound requests.",
                "status": "Failed",
                "severity": "High",
                "details": f"Found {len(violating)} HTTP connector(s) not configured with secure HTTPS protocol and TLS context.",
                "violating_files": violating,
                "achieved_snippets": []
            }
        else:
            return {
                "id": "BP-00009",
                "name": "HTTPS/TLS Context Enforcement",
                "description": "Enforce secure HTTPS/TLS transport protocols on listeners and outbound requests.",
                "status": "Achieved",
                "severity": "High",
                "details": "All HTTP listener and outbound request connections explicitly enforce secure HTTPS protocol and reference valid TLS Context definitions.",
                "violating_files": [],
                "achieved_snippets": achieved_snippets
            }

    def _check_input_validation_enforcement(self) -> dict:
        xml_files = [f for f in self.files_content.keys() if f.endswith(".xml")]
        if not xml_files:
            return {
                "id": "BP-00010",
                "name": "Input Validation Enforcement",
                "description": "Enforce request input constraints and block malformed payloads using explicit validation filters.",
                "status": "Not Applicable",
                "severity": "High",
                "details": "No Mule XML configuration files found in the project.",
                "violating_files": [],
                "achieved_snippets": []
            }
            
        has_validation = False
        for content in self.files_content.values():
            if "<validation:" in content:
                has_validation = True
                break
                
        achieved_snippets = self._extract_achieved_elements(["//*[contains(namespace-uri(), 'validation')]"])
        
        if has_validation:
            return {
                "id": "BP-00010",
                "name": "Input Validation Enforcement",
                "description": "Enforce request input constraints and block malformed payloads using explicit validation filters.",
                "status": "Achieved",
                "severity": "High",
                "details": "Input validation checks are configured in application flows to protect downstream systems.",
                "violating_files": [],
                "achieved_snippets": achieved_snippets
            }
        else:
            has_http_listener = any("<http:listener " in c for c in self.files_content.values())
            return {
                "id": "BP-00010",
                "name": "Input Validation Enforcement",
                "description": "Enforce request input constraints and block malformed payloads using explicit validation filters.",
                "status": "Failed" if has_http_listener else "Achieved",
                "severity": "High",
                "details": "Inbound HTTP endpoints are exposed but no validation module filters (e.g. <validation:is-not-blank>) are configured to block malformed requests." if has_http_listener else "No active listener endpoints requiring input validation filters were found.",
                "violating_files": xml_files[:1] if has_http_listener else [],
                "achieved_snippets": []
            }

    def _check_munit_coverage(self) -> dict:
        munit_files = [f for f in self.files_content.keys() if 'src/test/munit/' in f.replace('\\', '/') and f.endswith('.xml')]
        achieved_snippets = []
        for file_path in munit_files:
            content = self.files_content[file_path]
            try:
                import io
                root = ET.parse(io.BytesIO(content.encode('utf-8'))).getroot()
                namespaces = {k: v for k, v in root.nsmap.items() if k is not None}
                elems = root.xpath("//*[local-name()='test']", namespaces=namespaces)
                for elem in elems[:2]:
                    code_str = ET.tostring(elem, encoding='utf-8', pretty_print=True).decode('utf-8')
                    achieved_snippets.append({
                        "file_path": file_path,
                        "code": code_str.strip()
                    })
            except Exception:
                pass

        if munit_files and achieved_snippets:
            return {
                "id": "BP-00011",
                "name": "MUnit Test Suite Coverage",
                "description": "Ensure MUnit test suites are configured for verifying flow logic, response headers, and exception mapping.",
                "status": "Achieved",
                "severity": "High",
                "details": f"Found {len(munit_files)} MUnit test suite file(s) containing active validation assertions.",
                "violating_files": [],
                "achieved_snippets": achieved_snippets
            }
        else:
            return {
                "id": "BP-00011",
                "name": "MUnit Test Suite Coverage",
                "description": "Ensure MUnit test suites are configured for verifying flow logic, response headers, and exception mapping.",
                "status": "Failed",
                "severity": "High",
                "details": "No MUnit test suites or validation assertions were found in the project's test resources.",
                "violating_files": [f for f in self.files_content.keys() if f.endswith(".xml")][:1],
                "achieved_snippets": []
            }

    def _check_env_properties(self) -> dict:
        env_files = []
        for key in self.files_content.keys():
            normalized = key.replace('\\', '/').lower()
            if any(p in normalized for p in ['dev-properties', 'prod-properties', 'test-properties', 'accint-properties']) and (normalized.endswith('.yaml') or normalized.endswith('.properties')):
                env_files.append(key)
        
        achieved_snippets = []
        for f in env_files:
            content = self.files_content[f]
            snippet_lines = content.split('\n')[:10]
            achieved_snippets.append({
                "file_path": f,
                "code": '\n'.join(snippet_lines)
            })

        if env_files:
            return {
                "id": "BP-00012",
                "name": "Environment Properties Segregation",
                "description": "Separate environment-specific configuration properties (dev, test, prod) from standard global properties to support CI/CD pipelines.",
                "status": "Achieved",
                "severity": "Medium",
                "details": f"Environment-specific property files are segregated correctly: {', '.join([os.path.basename(f) for f in env_files])}.",
                "violating_files": [],
                "achieved_snippets": achieved_snippets[:3]
            }
        else:
            return {
                "id": "BP-00012",
                "name": "Environment Properties Segregation",
                "description": "Separate environment-specific configuration properties (dev, test, prod) from standard global properties to support CI/CD pipelines.",
                "status": "Failed",
                "severity": "Medium",
                "details": "No environment-segregated configuration property files (e.g., dev-properties.yaml) were detected.",
                "violating_files": [f for f in self.files_content.keys() if f.endswith(".yaml") or f.endswith(".properties")][:1],
                "achieved_snippets": []
            }

    def _check_dwl_standards(self) -> dict:
        transforms = self._extract_achieved_elements(["//*[local-name()='transform' or local-name()='set-payload']"])
        achieved_snippets = []
        for t in transforms:
            if "%dw 2.0" in t["code"] and "output" in t["code"]:
                achieved_snippets.append(t)
                
        if achieved_snippets:
            return {
                "id": "BP-00013",
                "name": "DataWeave Version and Header Standards",
                "description": "Verify that DataWeave scripts declare explicit version headers (%dw 2.0) and output formats (application/json, application/java).",
                "status": "Achieved",
                "severity": "Medium",
                "details": "DataWeave scripts successfully declare %dw version headers and output MIME formats.",
                "violating_files": [],
                "achieved_snippets": achieved_snippets[:3]
            }
        else:
            return {
                "id": "BP-00013",
                "name": "DataWeave Version and Header Standards",
                "description": "Verify that DataWeave scripts declare explicit version headers (%dw 2.0) and output formats (application/json, application/java).",
                "status": "Failed",
                "severity": "Medium",
                "details": "DataWeave configurations are missing standard %dw 2.0 or output directives.",
                "violating_files": [f for f in self.files_content.keys() if f.endswith(".xml")][:1],
                "achieved_snippets": []
            }

    def _check_choice_otherwise(self) -> dict:
        choices = self._extract_achieved_elements(["//*[local-name()='choice']"])
        if not choices:
            return {
                "id": "BP-00014",
                "name": "Choice Router Fallback Configuration",
                "description": "Ensure all Choice Router components declare an <otherwise> fallback block to handle unmatched routing conditions cleanly.",
                "status": "Not Applicable",
                "severity": "Medium",
                "details": "No Choice Router components found in the codebase.",
                "violating_files": [],
                "achieved_snippets": []
            }
            
        violating = []
        achieved_snippets = []
        for c in choices:
            if "otherwise" not in c["code"].lower():
                violating.append(c["file_path"])
            else:
                achieved_snippets.append(c)
                
        violating = sorted(list(set(violating)))
        
        if violating:
            return {
                "id": "BP-00014",
                "name": "Choice Router Fallback Configuration",
                "description": "Ensure all Choice Router components declare an <otherwise> fallback block to handle unmatched routing conditions cleanly.",
                "status": "Failed",
                "severity": "Medium",
                "details": f"Found {len(violating)} Choice Router(s) missing default <otherwise> blocks.",
                "violating_files": violating,
                "achieved_snippets": []
            }
        else:
            return {
                "id": "BP-00014",
                "name": "Choice Router Fallback Configuration",
                "description": "Ensure all Choice Router components declare an <otherwise> fallback block to handle unmatched routing conditions cleanly.",
                "status": "Achieved",
                "severity": "Medium",
                "details": "All Choice Routers have a default <otherwise> path configured to handle unmatched routing logic.",
                "violating_files": [],
                "achieved_snippets": achieved_snippets[:3]
            }

    def _check_logger_categories(self) -> dict:
        loggers = self._extract_achieved_elements(["//*[local-name()='logger']"])
        if not loggers:
            return {
                "id": "BP-00015",
                "name": "Logger Category Standards",
                "description": "Enforce explicit category definitions on all Logger elements to allow targeted log level configuration and prevent console log spam.",
                "status": "Not Applicable",
                "severity": "Low",
                "details": "No Logger components found in the codebase.",
                "violating_files": [],
                "achieved_snippets": []
            }
            
        with_category = []
        without_category = []
        for l in loggers:
            if 'category=' in l["code"]:
                with_category.append(l)
            else:
                without_category.append(l["file_path"])
                
        without_category = sorted(list(set(without_category)))
        
        ratio = len(with_category) / len(loggers) if loggers else 0
        
        if ratio < 0.8:
            return {
                "id": "BP-00015",
                "name": "Logger Category Standards",
                "description": "Enforce explicit category definitions on all Logger elements to allow targeted log level configuration and prevent console log spam.",
                "status": "Failed",
                "severity": "Low",
                "details": f"Only {len(with_category)} out of {len(loggers)} ({ratio:.1%}) loggers specify categories, falling below the 80.0% threshold.",
                "violating_files": without_category[:2],
                "achieved_snippets": []
            }
        else:
            return {
                "id": "BP-00015",
                "name": "Logger Category Standards",
                "description": "Enforce explicit category definitions on all Logger elements to allow targeted log level configuration and prevent console log spam.",
                "status": "Achieved",
                "severity": "Low",
                "details": f"Verified {len(with_category)} out of {len(loggers)} ({ratio:.1%}) loggers are configured with compliant log categories.",
                "violating_files": [],
                "achieved_snippets": with_category[:3]
            }
