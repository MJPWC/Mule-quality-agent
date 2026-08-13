import os
import platform

def get_safe_path(path: str) -> str:
    """
    Returns an absolute path with the Windows long path prefix if necessary.
    """
    abs_path = os.path.abspath(path)
    if platform.system() == "Windows" and not abs_path.startswith("\\\\?\\"):
        return "\\\\?\\" + abs_path
    return abs_path
