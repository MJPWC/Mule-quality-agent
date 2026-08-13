# MuleQube: MuleSoft Code Quality Agent

An AI-powered static code analysis, compliance verification, and best-practice audit agent for MuleSoft applications. MuleQube scans Mule XML configurations, DataWeave scripts, and properties files to detect security flaws, reliability issues, and design antipatterns. It integrates a local vector database (FAISS) with 10,000+ compliance rules and leverages Large Language Models (LLMs) like Claude or Llama to generate instant, context-aware remediation suggestions.

---

## Table of Contents
1. [System Prerequisites](#1-system-prerequisites-new-laptop-setup)
2. [Project Architecture](#2-project-architecture)
3. [Environment Configuration](#3-environment-configuration)
4. [Backend Setup & Run Steps](#4-backend-setup--run-steps)
5. [Frontend Setup & Run Steps](#5-frontend-setup--run-steps)
6. [How to Run the Test Suite](#6-how-to-run-the-test-suite)
7. [Running the Application](#7-running-the-application)
8. [Troubleshooting Guide](#8-troubleshooting-guide)

---

## 1. System Prerequisites (New Laptop Setup)

If you are setting this up on a brand new laptop (Windows-centric guide), install the following tools first:

### A. Install Git
* **Download**: [Git for Windows](https://git-scm.com/download/win)
* **Verify Installation**: Open PowerShell or Command Prompt and run:
  ```bash
  git --version
  ```

### B. Install Node.js (v18 or newer)
* **Download**: [Node.js LTS Version](https://nodejs.org/en) (Includes `npm`)
* **Verify Installation**:
  ```bash
  node --version
  npm --version
  ```

### C. Install Python (v3.10 or newer)
* **Download**: [Python for Windows](https://www.python.org/downloads/)
* **Important**: Make sure to check the box **"Add Python to PATH"** during installation.
* **Verify Installation**:
  ```bash
  python --version
  pip --version
  ```

---

## 2. Project Architecture

The workspace is organized into two main components:
* **/backend**: FastAPI server, static analysis rules engine, FAISS Vector database/RAG services, and LLM integrations (Claude & Llama).
* **/frontend**: A premium React application styled with Tailwind CSS, built using Vite, featuring interactive dashboards, PDF generation, and real-time chat with analysis reports.

---

## 3. Environment Configuration

The backend requires API keys to call AI models for code fixes and reports chat.

1. Navigate to the `backend` folder:
   ```bash
   cd backend
   ```
2. Create or edit the `.env` file (one has been pre-configured for your workspace, but ensure it contains your credentials):
   ```env
   GROQ_API_KEY="your-groq-api-key-here"
   ANTHROPIC_API_KEY="your-anthropic-api-key-here"
   ```

---

## 4. Backend Setup & Run Steps

Run the following commands inside your terminal from the root of the project:

### Step 1: Create a Python Virtual Environment
Keep your workspace clean by isolating dependencies in a virtual environment:
```powershell
# Navigate to backend directory
cd backend

# Create virtual environment named 'venv'
python -m venv venv
```

### Step 2: Activate the Virtual Environment
```powershell
# Windows PowerShell
.\venv\Scripts\Activate.ps1

# Windows Command Prompt (CMD)
.\venv\Scripts\activate.bat

# Linux / macOS
source venv/bin/activate
```
*(Your terminal command prompt should now show `(venv)` indicating the virtual environment is active).*

### Step 3: Upgrade pip and Install Dependencies
Ensure `pip` is up to date, then install the package requirements:
```bash
python -m pip install --upgrade pip
pip install -r requirements.txt
```

### Step 4: Start the FastAPI Backend Server
> [!NOTE]
> The pre-compiled rules databases (`mule_best_practices.csv`, `mule_rules_master.csv`) and FAISS vector indices (`best_practices_index.faiss`, `vector_index.faiss`) are already generated and included in the `backend/app/data` folder. You **do not** need to rebuild them for standard runs.
>
> If you ever need to reset or rebuild the indices/databases from scratch, you can optionally run:
> * `python generate_bp_rules.py` (re-generates the best practices CSV)
> * `python rebuild_index.py` (rebuilds the FAISS vector search index)

Launch the backend server:
```bash
python app/main.py
# Or run via uvicorn directly:
uvicorn app.main:app --reload --port 8000
```
*The API documentation will be available at `http://localhost:8000/docs`.*

---

## 5. Frontend Setup & Run Steps

Open a new terminal window/tab from the root of the project:

### Step 1: Navigate to the Frontend Directory
```bash
cd frontend
```

### Step 2: Install Node.js Dependencies
Install all package dependencies defined in `package.json`:
```bash
npm install
```

### Step 3: Start Vite Dev Server
Run the frontend application locally:
```bash
npm run dev
```
*The console will display the local address, typically `http://localhost:5173/`.*

---

## 6. How to Run the Test Suite

Before scanning files, verify that the rules engine and vector search indices are working as expected by running the tests:

```bash
# Navigate to backend (ensure venv is activated)
cd backend
python verify_fix.py
```
*You should see `[SUCCESS] ALL TESTS PASSED SUCCESSFULLY!` printed in the console.*

---

## 7. Running the Application

1. Open your web browser and navigate to `http://localhost:5173`.
2. **Scan Source Options**:
   * **JAR/ZIP Upload**: Choose a local `.jar` or `.zip` file of your MuleSoft project.
   * **GitHub Repo**: Input a repository URL (e.g. `https://github.com/my-org/mule-app`), specify an optional personal access token (PAT), click **Connect & List Branches**, select a branch, and click **Start Analysis**.
3. **Analyze & Remediate**:
   * Inspect detected issues under **Issues** or compliance rules under **Best Practices**.
   * Request AI suggestions powered by Claude or Llama to get drop-in code fixes.
   * Customize/add new validation rules in the **Ruleset Configurator**.
   * Export the analysis report with full code-context fixes into a professional **PDF Report**.

---

## 8. Troubleshooting Guide

### 1. Pre-compiled Packages (FAISS, LXML)
Since corporate (PwC) environments restrict administrative installers (like Visual Studio C++ Build Tools), dependencies are configured to install using pre-compiled Windows wheels from PyPI.
* **Note**: No compilation or local C++ compilers are needed. A normal `pip install -r requirements.txt` will automatically locate and install these pre-built binaries. If you see any caching issues, try:
  ```bash
  pip install --only-binary :all: -r requirements.txt
  ```

### 2. Powershell Script Execution Policy Error
When executing `.\venv\Scripts\Activate.ps1`, you might see a warning stating script execution is disabled on this system.
* **Solution**: Run PowerShell as Administrator and execute:
  ```powershell
  Set-ExecutionPolicy -ExecutionPolicy RemoteSigned -Scope CurrentUser
  ```

### 3. API Connection Refused / CORS Issues
If the frontend shows "Analysis failed. Check your network or server." on upload:
* **Solution**: Make sure the backend FastAPI application is running on port `8000` (e.g., `uvicorn app.main:app --reload --port 8000`). If you changed the backend port, update the `API_BASE_URL` at the top of [App.jsx](file:///d:/code-quality-agent/frontend/src/App.jsx#L6) in the frontend.
