import os
import json
import shutil
from typing import Any, Dict, Optional
from ..core.utils import get_safe_path

class StorageService:
    def __init__(self, base_path: str = "data"):
        self.base_path = base_path
        self.uploads_path = os.path.join(base_path, "uploads")
        self.extracted_path = os.path.join(base_path, "extracted")
        self.reports_path = os.path.join(base_path, "reports")
        self.logs_path = os.path.join(base_path, "logs")
        
        # Ensure directories exist
        for path in [self.uploads_path, self.extracted_path, self.reports_path, self.logs_path]:
            os.makedirs(path, exist_ok=True)

    def save_file(self, folder: str, filename: str, content: bytes):
        path = get_safe_path(os.path.join(self.base_path, folder, filename))
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "wb") as f:
            f.write(content)
        return path

    def save_report(self, scan_id: str, data: Dict[str, Any]):
        path = os.path.join(self.reports_path, f"{scan_id}.json")
        with open(path, "w", encoding="utf-8") as f:
            json.dump(data, f, indent=4)
        return path

    def save_metadata(self, scan_id: str, data: Dict[str, Any]):
        path = os.path.join(self.uploads_path, f"{scan_id}.meta.json")
        with open(path, "w", encoding="utf-8") as f:
            json.dump(data, f, indent=4)
        return path

    def get_metadata(self, scan_id: str) -> Optional[Dict[str, Any]]:
        path = os.path.join(self.uploads_path, f"{scan_id}.meta.json")
        if os.path.exists(path):
            with open(path, "r", encoding="utf-8") as f:
                return json.load(f)
        return None

    def get_report(self, scan_id: str) -> Optional[Dict[str, Any]]:
        path = os.path.join(self.reports_path, f"{scan_id}.json")
        if os.path.exists(path):
            with open(path, "r", encoding="utf-8") as f:
                return json.load(f)
        return None

    def get_extracted_path(self, scan_id: str) -> str:
        return os.path.join(self.extracted_path, scan_id)

    def cleanup_extraction(self, scan_id: str):
        import time
        import stat
        path = get_safe_path(self.get_extracted_path(scan_id))
        
        def remove_readonly(func, path, excinfo):
            os.chmod(path, stat.S_IWRITE)
            func(path)

        # Increased retry logic for stubborn Windows file locks
        for i in range(5):
            try:
                if os.path.exists(path):
                    shutil.rmtree(path, onerror=remove_readonly)
                break
            except Exception as e:
                print(f"Cleanup attempt {i+1} failed for {scan_id}: {e}")
                time.sleep(2) # Longer wait
