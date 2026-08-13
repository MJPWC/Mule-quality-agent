import os
import re
import yaml

class PropertiesAnalyzer:
    def __init__(self, report: dict):
        self.report = report
        self.files_content = report.get("files_content", {})

    def analyze(self) -> dict:
        # 1. Locate property files (excluding target/ and test folders)
        prop_files = {}
        for path, content in self.files_content.items():
            normalized = path.replace('\\', '/').lower()
            if (normalized.endswith('.yaml') or normalized.endswith('.properties')) and 'src/test/' not in normalized:
                # Exclude secure property files and ruleset configuration files completely from analysis
                basename = os.path.basename(path).lower()
                if 'secure' not in basename and 'ruleset' not in basename:
                    prop_files[path] = content

        # 2. Parse and flatten property files
        parsed_files = {}
        for path, content in prop_files.items():
            try:
                if path.endswith('.yaml') or path.endswith('.yml'):
                    data = yaml.safe_load(content) or {}
                    flat = self._flatten_dict(data)
                else:
                    flat = self._parse_properties_file(content)
                parsed_files[path] = flat
            except Exception as e:
                print(f"Error parsing property file {path}: {e}")

        # 3. Group files by standard vs secure
        # Environments typically checked: dev, test, prod, accint, uat, stage
        groups = {
            "standard": {},
            "secure": {},
            "common": {}
        }
        
        for path, flat in parsed_files.items():
            filename = os.path.basename(path).lower()
            if 'secure' in filename:
                groups["secure"][path] = flat
            elif filename == 'properties.yaml' or filename == 'properties.properties':
                groups["common"][path] = flat
            else:
                groups["standard"][path] = flat

        # 4. Compare keys and find duplicates
        files_analysis = []
        duplicates = []
        
        for group_name in ["standard", "secure"]:
            grouped_files = groups[group_name]
            if len(grouped_files) <= 1:
                continue

            all_keys = set()
            for flat in grouped_files.values():
                all_keys.update(flat.keys())

            # Missing keys per file
            for path, flat in grouped_files.items():
                missing = sorted(list(all_keys - set(flat.keys())))
                
                # Format file name
                file_name = os.path.basename(path)
                files_analysis.append({
                    "file_path": path,
                    "file_name": file_name,
                    "type": group_name,
                    "keys_count": len(flat),
                    "missing_keys": missing,
                    "defined_keys": flat
                })

            # Check duplicate key-value pairs across ALL files in the group
            first_path = list(grouped_files.keys())[0]
            for key, val in grouped_files[first_path].items():
                all_match = True
                for other_path, other_flat in grouped_files.items():
                    if key not in other_flat or str(other_flat[key]) != str(val):
                        all_match = False
                        break
                if all_match:
                    duplicates.append({
                        "key": key,
                        "value": val,
                        "type": group_name,
                        "suggestion": f"Key '{key}' with value '{val}' is identical across all {group_name} environment property files. It is recommended to move this key-value pair into the common properties file to avoid redundancy."
                    })

        # Also add common files to files_analysis list
        for path, flat in groups["common"].items():
            files_analysis.append({
                "file_path": path,
                "file_name": os.path.basename(path),
                "type": "common",
                "keys_count": len(flat),
                "missing_keys": [],
                "defined_keys": flat
            })

        # 5. Extract referenced property placeholders in XML
        referenced_keys = {}
        placeholder_regex = re.compile(r'\$\{([^}]+)\}')
        dwl_p_regex = re.compile(r'\bp\(\s*[\'"]([^\'\"]+)[\'"]\s*\)')
        
        # System keys to ignore (common system/Maven variables)
        ignored_patterns = re.compile(r'^(env|mule\.env|mule\.home|app\.name|app\.home|project\..+|secure::.+)$', re.IGNORECASE)

        for path, content in self.files_content.items():
            # Scan Mule XML files
            if not path.endswith('.xml') or 'src/test/' in path.replace('\\', '/'):
                continue
                
            lines = content.split('\n')
            for line_num, line in enumerate(lines, 1):
                # Extract ${placeholder}
                for match in placeholder_regex.finditer(line):
                    raw_key = match.group(1).strip()
                    if raw_key.lower().startswith('secure::'):
                        continue # Skip secure property placeholders completely
                    key = raw_key
                    
                    if '$' not in key and not ignored_patterns.match(key) and ':' not in key and 'sys:' not in key:
                        if key not in referenced_keys:
                            referenced_keys[key] = []
                        referenced_keys[key].append({"file_path": path, "line": line_num})

                # Extract p('property')
                for match in dwl_p_regex.finditer(line):
                    key = match.group(1).strip()
                    if key.lower().startswith('secure::'):
                        continue # Skip secure property placeholders completely
                    if not ignored_patterns.match(key) and ':' not in key and 'sys:' not in key:
                        if key not in referenced_keys:
                            referenced_keys[key] = []
                        referenced_keys[key].append({"file_path": path, "line": line_num})

        # 6. Verify placeholders resolution
        all_defined_keys = set()
        for flat in parsed_files.values():
            all_defined_keys.update(flat.keys())

        unresolved_references = []
        for ref_key, occurrences in referenced_keys.items():
            if ref_key not in all_defined_keys:
                unresolved_references.append({
                    "key": ref_key,
                    "occurrences": occurrences,
                    "suggestion": f"Key '{ref_key}' is referenced in codebase but is not defined in any environment or common properties files."
                })

        # 7. Calculate drift issues across standard files
        drift_issues = []
        standard_files = groups["standard"]
        if len(standard_files) > 1:
            all_standard_keys = set()
            for flat in standard_files.values():
                all_standard_keys.update(flat.keys())
                
            for key in sorted(all_standard_keys):
                defined_in = []
                missing_in = []
                for path, flat in standard_files.items():
                    filename = os.path.basename(path)
                    if key in flat:
                        defined_in.append(filename)
                    else:
                        missing_in.append(filename)
                
                # If a key is missing in at least one file, it is a drift issue
                if missing_in:
                    drift_issues.append({
                        "key": key,
                        "defined_in": defined_in,
                        "missing_in": missing_in
                    })

        return {
            "files": files_analysis,
            "duplicates": duplicates,
            "unresolved_references": unresolved_references,
            "drift_issues": drift_issues
        }

    def _flatten_dict(self, d, prefix='') -> dict:
        items = {}
        if not isinstance(d, dict):
            return {prefix.rstrip('.'): d}
        for k, v in d.items():
            new_key = f"{prefix}{k}"
            if isinstance(v, dict):
                items.update(self._flatten_dict(v, new_key + '.'))
            else:
                items[new_key] = v
        return items

    def _parse_properties_file(self, content: str) -> dict:
        flat = {}
        for line in content.split('\n'):
            line = line.strip()
            if not line or line.startswith('#') or line.startswith('!'):
                continue
            if '=' in line:
                k, v = line.split('=', 1)
                flat[k.strip()] = v.strip()
        return flat
