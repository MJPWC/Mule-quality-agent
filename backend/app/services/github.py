import os
import subprocess
import shutil
from slugify import slugify

class GithubService:
    def __init__(self, storage_service):
        self.storage = storage_service
        # Default git path, can be overridden if needed
        self.git_path = r"C:\Program Files\Git\bin\git.exe"
        if not os.path.exists(self.git_path):
            self.git_path = "git" # Fallback to PATH

    def clone_repo(self, repo_url: str, token: str = None, branch: str = None) -> str:
        """
        Clones a GitHub repository directly into the extraction folder.
        Uses a token if provided, and a specific branch if specified.
        """
        # Clean URL (remove trailing slash or .git)
        clean_url = repo_url.rstrip('/')
        if clean_url.endswith('.git'):
            clean_url = clean_url[:-4]
            
        repo_name = clean_url.split("/")[-1]
        scan_id = f"gh-{slugify(repo_name)}"
        if branch:
            scan_id = f"{scan_id}-{slugify(branch)}"
        
        target_path = self.storage.get_extracted_path(scan_id)
        
        # Cleanup existing extraction to avoid mixing files
        self.storage.cleanup_extraction(scan_id)
        
        # Prepare URL with token if provided
        auth_url = repo_url
        if token:
            if "github.com" in repo_url and "https://" in repo_url:
                auth_url = repo_url.replace("https://", f"https://{token}@")
                print(f"Authenticating with token for: {repo_name}")
        
        # Build command
        cmd = [self.git_path, "clone", "--depth", "1"]
        if branch:
            cmd.extend(["--branch", branch])
            print(f"Cloning branch: {branch}")
        else:
            print(f"Cloning default branch for: {repo_url}")
            
        cmd.extend([auth_url, target_path])
            
        # Run git clone
        try:
            process = subprocess.run(
                cmd,
                capture_output=True,
                text=True,
                check=True
            )
            return scan_id
        except subprocess.CalledProcessError as e:
            raise Exception(f"Git Clone Error: {e.stderr}")
        except FileNotFoundError:
            raise Exception("Git not found. Please ensure Git is installed.")

    def get_branches(self, repo_url: str, token: str = None) -> list:
        """
        Fetches the list of branches for a remote repository without cloning.
        """
        # Prepare URL with token if provided
        auth_url = repo_url
        if token:
            if "github.com" in repo_url and "https://" in repo_url:
                auth_url = repo_url.replace("https://", f"https://{token}@")
        
        try:
            process = subprocess.run(
                [self.git_path, "ls-remote", "--heads", auth_url],
                capture_output=True,
                text=True,
                check=True
            )
            
            branches = []
            for line in process.stdout.splitlines():
                if "\trefs/heads/" in line:
                    branch_name = line.split("\trefs/heads/")[-1]
                    branches.append(branch_name)
            
            return branches
        except subprocess.CalledProcessError as e:
            raise Exception(f"Failed to fetch branches: {e.stderr}")
        except Exception as e:
            raise Exception(f"Error connecting to repository: {str(e)}")
