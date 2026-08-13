import os
import lxml.etree as ET
from ..models.analysis import Issue
from ..core.utils import get_safe_path

class RuleEngine:
    def __init__(self, base_path: str):
        self.base_path = base_path
        self.issues = []

    def analyze(self, files_map: dict):
        for xml_file in files_map.get("mule_xml", []):
            self._check_xml_rules(xml_file)
        
        for dwl_file in files_map.get("dwl", []):
            self._check_dwl_rules(dwl_file)
            
        return self.issues

    def _check_xml_rules(self, file_path: str):
        norm_path = file_path.replace('\\', '/')
        if "log4j2" in norm_path or "pom.xml" in norm_path or "src/test/" in norm_path or "exchange_modules" in norm_path or "target/" in norm_path:
            return
            
        full_path = get_safe_path(os.path.join(self.base_path, file_path))
        try:
            with open(full_path, "rb") as f:
                content_bytes = f.read()
                
            content_str = content_bytes.decode('utf-8', errors='ignore')
            if "<mule" not in content_str:
                return
                
            import io
            tree = ET.parse(io.BytesIO(content_bytes))
            root = tree.getroot()
            namespaces = {k: v for k, v in root.nsmap.items() if k is not None}
            
            # Rule: API Kit should be used if it's an API project
            # (Simple heuristic: check for apikit:config)
            apikit_config = root.xpath("//*[local-name()='config' and namespace-uri()='http://www.mulesoft.org/schema/mule/mule-apikit']", namespaces=namespaces)
            # This is just an example, more complex logic would be here
            
            # Rule: Hardcoded passwords/secrets in config
            for elem in root.iter():
                for attr, value in elem.attrib.items():
                    attr_lower = attr.lower()
                    is_sensitive = False
                    
                    if "password" in attr_lower or "secret" in attr_lower:
                        is_sensitive = True
                    elif attr_lower in ["token", "securitytoken", "passcode", "passphrase"]:
                        is_sensitive = True
                    elif attr_lower == "key" or "encryptionkey" in attr_lower:
                        # Only flag 'key' if the element itself is a security/encryption/secure-properties config
                        elem_tag_lower = elem.tag.lower()
                        if "secure" in elem_tag_lower or "encrypt" in elem_tag_lower or "crypto" in elem_tag_lower:
                            is_sensitive = True
                            
                    if is_sensitive and "${" not in value:
                        self.issues.append(Issue(
                            severity="High",
                            category="Security",
                            type="Insecure Config",
                            description=f"Potential hardcoded secret in attribute '{attr}'",
                            file_path=file_path,
                            fix_suggestion="Use property placeholders (e.g., ${secure::db.password})"
                        ))

            # Rule: Missing error handling
            # (Check if there's an error-handler or global-property for it)
            # ... implementation ...

        except Exception as e:
            print(f"Error parsing XML {file_path}: {e}")

    def _check_dwl_rules(self, file_path: str):
        full_path = get_safe_path(os.path.join(self.base_path, file_path))
        with open(full_path, "r") as f:
            content = f.read()
            
            # Rule: String concatenation in SOQL/SQL (Injection risk)
            if "++" in content and ("SELECT" in content.upper() or "WHERE" in content.upper()):
                self.issues.append(Issue(
                    severity="High",
                    category="Security",
                    type="SQL Injection",
                    description="Potential SQL/SOQL injection via string concatenation in DataWeave",
                    file_path=file_path,
                    fix_suggestion="Use parameterized queries or bound variables"
                ))

            # Rule: Hardcoded API versions
            if "/v1/" in content or "/v2/" in content:
                self.issues.append(Issue(
                    severity="Low",
                    category="Maintainability",
                    type="Hardcoded Version",
                    description="Hardcoded API version detected",
                    file_path=file_path,
                    fix_suggestion="Externalize API versions in properties or configuration"
                ))
