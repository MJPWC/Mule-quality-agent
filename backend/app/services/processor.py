import zipfile
import os
import shutil
from typing import List
from ..core.utils import get_safe_path

class JarProcessor:
    def __init__(self, storage_service):
        self.storage = storage_service

    def extract(self, scan_id: str, jar_path: str) -> str:
        base_extract_to = self.storage.get_extracted_path(scan_id)
        
        with zipfile.ZipFile(jar_path, 'r') as zip_ref:
            for member in zip_ref.namelist():
                # Construct safe path for each member
                target_path = get_safe_path(os.path.join(base_extract_to, member))
                
                if member.endswith('/'):
                    os.makedirs(target_path, exist_ok=True)
                else:
                    os.makedirs(os.path.dirname(target_path), exist_ok=True)
                    with zip_ref.open(member) as source, open(target_path, "wb") as target:
                        shutil.copyfileobj(source, target)
        
        return base_extract_to

    def find_files(self, scan_id: str) -> dict:
        base_path = self.storage.get_extracted_path(scan_id)
        files_map = {
            "mule_xml": [],
            "dwl": [],
            "raml": [],
            "configs": []
        }
        
        for root, dirs, files in os.walk(base_path):
            for file in files:
                full_path = os.path.join(root, file)
                rel_path = os.path.relpath(full_path, base_path)
                
                if file.endswith(".xml"):
                    # Check if it's a Mule XML (simplistic check for now)
                    files_map["mule_xml"].append(rel_path)
                elif file.endswith(".dwl"):
                    files_map["dwl"].append(rel_path)
                elif file.endswith(".raml") or file.endswith(".yaml") or file.endswith(".yml"):
                    if "api" in root.lower() or file.endswith(".raml"):
                        files_map["raml"].append(rel_path)
                    else:
                        files_map["configs"].append(rel_path)
                elif file.endswith(".properties"):
                    files_map["configs"].append(rel_path)
                    
        return files_map
