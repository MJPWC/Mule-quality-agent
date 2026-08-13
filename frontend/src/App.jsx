import React, { useState } from 'react';
import axios from 'axios';
import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';

const API_BASE_URL = 'http://localhost:8000';

const highlightXML = (code) => {
  if (!code) return '';
  const escapeHtml = (str) => {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  };

  const xmlRegex = /(<!--[\s\S]*?-->)|(<\?[\s\S]*?\?>)|(<!\[CDATA\[[\s\S]*?\]\]>)|(<\/?[a-zA-Z0-9:\-_]+)([\s\S]*?)(\/?>)/g;
  let lastIndex = 0;
  let html = '';
  let match;

  while ((match = xmlRegex.exec(code)) !== null) {
    if (match.index > lastIndex) {
      html += escapeHtml(code.slice(lastIndex, match.index));
    }

    if (match[1]) {
      html += `<span class="text-slate-400 italic">${escapeHtml(match[1])}</span>`;
    } else if (match[2]) {
      html += `<span class="text-indigo-500 font-medium">${escapeHtml(match[2])}</span>`;
    } else if (match[3]) {
      html += `<span class="text-amber-700">${escapeHtml(match[3])}</span>`;
    } else if (match[4]) {
      const tagStart = match[4];
      const tagBody = match[5];
      const tagEnd = match[6];

      html += `<span class="text-[#0550ae] font-semibold">${escapeHtml(tagStart)}</span>`;

      if (tagBody) {
        const attrRegex = /([\w:\-]+)\s*=\s*(['"])([\s\S]*?)\2/g;
        let lastAttrIndex = 0;
        let attrMatch;
        let highlightedBody = '';

        while ((attrMatch = attrRegex.exec(tagBody)) !== null) {
          if (attrMatch.index > lastAttrIndex) {
            highlightedBody += escapeHtml(tagBody.slice(lastAttrIndex, attrMatch.index));
          }
          const attrName = attrMatch[1];
          const quote = attrMatch[2];
          const attrVal = attrMatch[3];
          highlightedBody += `<span class="text-[#cf222e] font-semibold">${escapeHtml(attrName)}</span><span class="text-slate-500">=</span><span class="text-[#0a3069] font-medium">${quote}${escapeHtml(attrVal)}${quote}</span>`;
          lastAttrIndex = attrRegex.lastIndex;
        }

        if (lastAttrIndex < tagBody.length) {
          highlightedBody += escapeHtml(tagBody.slice(lastAttrIndex));
        }
        html += highlightedBody;
      }

      html += `<span class="text-[#0550ae] font-semibold">${escapeHtml(tagEnd)}</span>`;
    }

    lastIndex = xmlRegex.lastIndex;
  }

  if (lastIndex < code.length) {
    html += escapeHtml(code.slice(lastIndex));
  }

  return html;
};

const highlightDataWeaveOrYaml = (code) => {
  if (!code) return '';
  const escapeHtml = (str) => {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  };

  const regex = /(\/\/.*|\/\*[\s\S]*?\*\/|#.*)|(%dw\s+\d+\.\d+)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|\b(output|input|import|from|var|fun|ns|type|match|case|else|if|unless|do|using|map|filter|reduce|groupBy|orderBy|distinctBy|pluck|flatten|true|false|null|as|is)\b|\b(application\/[a-z]+|text\/[a-z]+)\b|\b(\d+(?:\.\d+)?)\b|\b([\w\-]+)(?=\s*:)/g;

  let lastIndex = 0;
  let html = '';
  let match;

  while ((match = regex.exec(code)) !== null) {
    if (match.index > lastIndex) {
      html += escapeHtml(code.slice(lastIndex, match.index));
    }

    if (match[1]) {
      html += `<span class="text-slate-400 italic">${escapeHtml(match[1])}</span>`;
    } else if (match[2]) {
      html += `<span class="text-indigo-600 font-bold">${escapeHtml(match[2])}</span>`;
    } else if (match[3]) {
      html += `<span class="text-[#0a3069] font-medium">${escapeHtml(match[3])}</span>`;
    } else if (match[4]) {
      html += `<span class="text-[#cf222e] font-semibold">${escapeHtml(match[4])}</span>`;
    } else if (match[5]) {
      html += `<span class="text-indigo-600 font-medium">${escapeHtml(match[5])}</span>`;
    } else if (match[6]) {
      html += `<span class="text-teal-600 font-medium">${escapeHtml(match[6])}</span>`;
    } else if (match[7]) {
      html += `<span class="text-[#0550ae] font-semibold">${escapeHtml(match[7])}</span>`;
    }

    lastIndex = regex.lastIndex;
  }

  if (lastIndex < code.length) {
    html += escapeHtml(code.slice(lastIndex));
  }

  return html;
};

const highlightCode = (code, filePathOrLang) => {
  if (!code) return '';
  const val = (filePathOrLang || '').toLowerCase();
  
  const isXml = val.endsWith('.xml') || 
                val.endsWith('.mflow') || 
                val === 'xml' || 
                val === 'mule config' ||
                code.trim().startsWith('<');
                
  if (isXml) {
    return highlightXML(code);
  }
  return highlightDataWeaveOrYaml(code);
};

function App() {
  const [file, setFile] = useState(null);
  const [githubUrl, setGithubUrl] = useState('');
  const [token, setToken] = useState('');
  const [branch, setBranch] = useState('');
  const [availableBranches, setAvailableBranches] = useState([]);
  const [isFetchingBranches, setIsFetchingBranches] = useState(false);
  const [analysisType, setAnalysisType] = useState('file'); // 'file' or 'github'
  const [status, setStatus] = useState('idle'); // idle, uploading, analyzing, completed, failed
  const [report, setReport] = useState(null);
  const [scanId, setScanId] = useState(null);
  const [error, setError] = useState(null);
  const [activeTab, setActiveTab] = useState('Dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [severityFilter, setSeverityFilter] = useState('All');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [isMetricsAuthed, setIsMetricsAuthed] = React.useState(false);

  React.useEffect(() => {
    if (activeTab !== 'AI Metrics') {
      setIsMetricsAuthed(false);
    }
  }, [activeTab]);

  const handleFileChange = (e) => {
    if (e.target.files && e.target.files[0]) {
      setFile(e.target.files[0]);
    }
  };

  const startAnalysis = async () => {
    if (!file) return;
    setStatus('uploading');
    setError(null);
    const formData = new FormData();
    formData.append('file', file);
    try {
      const uploadRes = await axios.post(`${API_BASE_URL}/upload`, formData);
      const sid = uploadRes.data.scan_id;
      setScanId(sid);
      setStatus('analyzing');
      await axios.post(`${API_BASE_URL}/analyze/${sid}`);
      pollReport(sid);
    } catch (err) {
      setError('Analysis failed. Check your network or server.');
      setStatus('failed');
    }
  };

  const startGithubAnalysis = async () => {
    if (!githubUrl) return;
    setStatus('analyzing');
    setError(null);
    try {
      const res = await axios.post(`${API_BASE_URL}/github-scan`, { 
        url: githubUrl,
        token: token,
        branch: branch
      });
      const sid = res.data.scan_id;
      setScanId(sid);
      pollReport(sid);
    } catch (err) {
      setError(err.response?.data?.detail || 'GitHub analysis failed. Check the URL and your connection.');
      setStatus('failed');
    }
  };

  const fetchBranches = async () => {
    if (!githubUrl) return;
    setIsFetchingBranches(true);
    setError(null);
    try {
      const res = await axios.post(`${API_BASE_URL}/github-branches`, { 
        url: githubUrl,
        token: token
      });
      setAvailableBranches(res.data.branches);
      if (res.data.branches.length > 0) {
        setBranch(res.data.branches.includes('main') ? 'main' : res.data.branches[0]);
      }
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to fetch branches. Verify your URL and Token.');
    } finally {
      setIsFetchingBranches(false);
    }
  };

  const pollReport = (sid) => {
    const interval = setInterval(async () => {
      try {
        const res = await axios.get(`${API_BASE_URL}/report/${sid}`);
        if (res.data.status === 'completed') {
          setReport(res.data);
          setStatus('completed');
          clearInterval(interval);
        } else if (res.data.status === 'failed') {
          setError(res.data.error || 'Analysis failed');
          setStatus('failed');
          clearInterval(interval);
        }
      } catch (err) {}
    }, 2000);
  };

  return (
    <div className="bg-surface text-on-surface min-h-screen">
      <Topbar />
      {/* Sidebar toggle — sits just below the heading pane */}
      <button
        onClick={() => setSidebarOpen((v) => !v)}
        title={sidebarOpen ? 'Hide menu' : 'Show menu'}
        aria-label={sidebarOpen ? 'Hide menu' : 'Show menu'}
        className="hidden md:flex fixed top-[72px] left-4 z-50 p-2 bg-surface border border-outline-variant shadow-sm hover:bg-surface-variant transition-colors rounded-full items-center justify-center text-primary cursor-pointer"
      >
        <span className="material-symbols-outlined">{sidebarOpen ? 'menu_open' : 'menu'}</span>
      </button>
      <div className="pt-16 flex min-h-screen">
        <Sidebar activeTab={activeTab} setActiveTab={setActiveTab} sidebarOpen={sidebarOpen} />

        <main className={`flex-1 ${sidebarOpen ? 'lg:ml-64' : 'lg:ml-0'} w-full h-[calc(100vh-64px)] flex flex-col transition-all duration-200 ease-in-out ${(activeTab === 'Issues' || activeTab === 'Best Practices' || activeTab === 'Properties Compare') && status === 'completed' ? 'overflow-hidden' : 'overflow-auto'}`}>
          {status === 'idle' || status === 'failed' ? (
            <div className="p-6 md:p-12 h-full">
              <WelcomeScreen 
                file={file} 
                handleFileChange={handleFileChange} 
                startAnalysis={startAnalysis}
                githubUrl={githubUrl}
                setGithubUrl={setGithubUrl}
                token={token}
                setToken={setToken}
                branch={branch}
                setBranch={setBranch}
                analysisType={analysisType}
                setAnalysisType={setAnalysisType}
                startGithubAnalysis={startGithubAnalysis}
                availableBranches={availableBranches}
                fetchBranches={fetchBranches}
                isFetchingBranches={isFetchingBranches}
                error={error}
              />
            </div>
          ) : status === 'uploading' || status === 'analyzing' ? (
            <div className="p-6 md:p-12 h-full">
              <ProgressScreen status={status} />
            </div>
          ) : status === 'completed' && report ? (
            <>
              {activeTab === 'Dashboard' && <div className="p-6 md:p-10"><DashboardScreen report={report} scanId={scanId} setActiveTab={setActiveTab} setSeverityFilter={setSeverityFilter} setCategoryFilter={setCategoryFilter} /></div>}
              {activeTab === 'Issues' && <IssuesScreen report={report} scanId={scanId} severityFilter={severityFilter} setSeverityFilter={setSeverityFilter} categoryFilter={categoryFilter} setCategoryFilter={setCategoryFilter} onReportUpdate={setReport} />}
              {activeTab === 'Best Practices' && <BestPracticesScreen report={report} scanId={scanId} />}
              {activeTab === 'Properties Compare' && <PropertiesCompareScreen report={report} scanId={scanId} />}
              {activeTab === 'Reports' && <div className="p-6 md:p-10"><ReportsScreen report={report} /></div>}
              {activeTab === 'AI Metrics' && (
                <div className="p-6 md:p-10">
                  {!isMetricsAuthed ? (
                    <MetricsLoginScreen onAuthSuccess={() => setIsMetricsAuthed(true)} />
                  ) : (
                    <AIMetricsScreen />
                  )}
                </div>
              )}
              {activeTab === 'Ruleset Configurator' && (
                <div className="p-6 md:p-10">
                  <RulesetConfiguratorScreen report={report} scanId={scanId} />
                </div>
              )}
              {activeTab === 'Settings' && <div className="p-6 md:p-10"><h2 className="text-2xl font-bold">Settings</h2></div>}
            </>
          ) : null}
        </main>
      </div>

      <MobileNav activeTab={activeTab} setActiveTab={setActiveTab} />
    </div>
  );
}

function Topbar() {
  return (
    <header className="fixed top-0 left-0 w-full h-16 z-50 bg-surface border-b-2 border-primary/80 flex justify-between items-center px-8 shadow-sm">
      <div className="flex items-center gap-4">
        <span className="material-symbols-outlined text-primary">grid_view</span>
        <span className="text-2xl font-bold tracking-tight text-primary font-manrope">MuleQube</span>
      </div>
      <div className="flex items-center gap-6">
        <div className="w-8 h-8 rounded-full bg-primary-fixed flex items-center justify-center text-primary font-bold text-xs">MQ</div>
      </div>
    </header>
  );
}

function Sidebar({ activeTab, setActiveTab, sidebarOpen }) {
  const navItems = [
    { label: 'Dashboard', icon: 'dashboard', fill: true },
    { label: 'Issues', icon: 'bug_report', fill: false },
    { label: 'Best Practices', icon: 'verified', fill: true },
    { label: 'Properties Compare', icon: 'compare', fill: true },
    { label: 'Reports', icon: 'description', fill: true },
    { label: 'AI Metrics', icon: 'analytics', fill: true },
    { label: 'Ruleset Configurator', icon: 'rule', fill: true }
  ];

  return (
    <aside className={`${sidebarOpen ? 'md:flex md:translate-x-0' : 'md:flex md:-translate-x-full md:opacity-0 md:pointer-events-none'} hidden fixed left-0 top-16 h-[calc(100vh-64px)] w-64 bg-[#FFF8F0] border-r border-outline-variant flex-col pt-16 pb-6 font-manrope font-medium transition-all duration-200 ease-in-out z-40`}>
      <div className="px-6 mb-8">
        <span className="text-[10px] uppercase tracking-widest text-on-surface-variant font-bold opacity-60">Analysis Engine</span>
      </div>
      <nav className="flex flex-col gap-1 w-full flex-1">
        {navItems.map((item) => {
          const isActive = activeTab === item.label;
          return (
            <a 
              key={item.label}
              href="#"
              onClick={(e) => { e.preventDefault(); setActiveTab(item.label); }}
              className={`flex items-center gap-3 px-6 py-3 transition-all duration-200 text-sm ${isActive ? 'text-primary border-l-4 border-primary bg-white/70 font-bold' : 'text-on-surface hover:text-primary bg-transparent'}`}
            >
              <span className="material-symbols-outlined" style={{ fontVariationSettings: isActive && item.fill ? "'FILL' 1" : undefined }}>{item.icon}</span>
              <span>{item.label}</span>
            </a>
          );
        })}
      </nav>
    </aside>
  );
}

function MobileNav({ activeTab, setActiveTab }) {
  const navItems = [
    { label: 'Dash', icon: 'dashboard', val: 'Dashboard' },
    { label: 'Issues', icon: 'bug_report', val: 'Issues' },
    { label: 'Practices', icon: 'verified', val: 'Best Practices' },
    { label: 'Properties', icon: 'compare', val: 'Properties Compare' },
    { label: 'Reports', icon: 'description', val: 'Reports' },
    { label: 'AI', icon: 'analytics', val: 'AI Metrics' },
    { label: 'Ruleset', icon: 'rule', val: 'Ruleset Configurator' },
    { label: 'Settings', icon: 'settings', val: 'Settings' }
  ];

  return (
    <nav className="md:hidden fixed bottom-0 left-0 w-full bg-surface flex justify-around items-center h-16 px-4 z-50 border-t border-surface-variant font-manrope shadow-[0_-1px_0_0_rgba(0,0,0,0.05)]">
      {navItems.map(item => {
        const isActive = activeTab === item.val;
        return (
          <button 
            key={item.val}
            onClick={() => setActiveTab(item.val)}
            className={`flex flex-col items-center justify-center ${isActive ? 'text-primary' : 'text-on-surface-variant'}`}
          >
            <span className="material-symbols-outlined" style={{ fontVariationSettings: isActive ? "'FILL' 1" : undefined }}>{item.icon}</span>
            <span className="text-[10px] font-bold mt-1">{item.label}</span>
          </button>
        );
      })}
    </nav>
  );
}

function WelcomeScreen({ file, handleFileChange, startAnalysis, githubUrl, setGithubUrl, token, setToken, branch, setBranch, analysisType, setAnalysisType, startGithubAnalysis, availableBranches, fetchBranches, isFetchingBranches, error }) {
  return (
    <div className="max-w-5xl mx-auto w-full animate-[fadeIn_0.5s_ease-out]">
      <section className="mb-12 mt-4 text-center md:text-left">
        <h1 className="text-4xl md:text-5xl font-extrabold text-on-surface tracking-tight mb-4 font-manrope">
          Analyze your Mule Application
        </h1>
        <p className="text-lg text-on-surface-variant font-medium max-w-xl mx-auto md:mx-0">
          Select an analysis source to start the audit. Our agent will scan for performance, security, and enterprise standards.
        </p>
      </section>

      <section className="mb-16">
        {/* Source Toggle */}
        <div className="flex justify-center md:justify-start mb-8 gap-4">
          <button 
            onClick={() => setAnalysisType('file')}
            className={`px-6 py-2 rounded-full font-bold text-sm transition-all flex items-center gap-2 ${analysisType === 'file' ? 'bg-primary text-white shadow-md' : 'bg-surface-container-high text-on-surface-variant hover:bg-surface-variant'}`}
          >
            <span className="material-symbols-outlined text-sm">upload_file</span>
            JAR/ZIP Upload
          </button>
          <button 
            onClick={() => setAnalysisType('github')}
            className={`px-6 py-2 rounded-full font-bold text-sm transition-all flex items-center gap-2 ${analysisType === 'github' ? 'bg-primary text-white shadow-md' : 'bg-surface-container-high text-on-surface-variant hover:bg-surface-variant'}`}
          >
            <span className="material-symbols-outlined text-sm" style={{ fontVariationSettings: "'FILL' 1" }}>hub</span>
            GitHub Repo
          </button>
        </div>

        <div className="relative group">
          <div className="absolute -inset-1 bg-gradient-to-r from-primary/10 to-primary-container/10 rounded-xl blur opacity-25 group-hover:opacity-50 transition duration-1000 group-hover:duration-200"></div>
          <div className="relative flex flex-col items-center justify-center border-2 border-dashed border-outline-variant bg-surface-container-lowest p-12 md:p-20 rounded-xl transition-all duration-300 hover:bg-surface-container-low group shadow-sm">
            
            {analysisType === 'file' ? (
              <>
                <div className="w-20 h-20 signature-gradient rounded-full flex items-center justify-center text-white mb-6 shadow-xl shadow-primary/20 scale-100 group-hover:scale-110 duration-150">
                  <span className="material-symbols-outlined text-4xl" style={{ fontVariationSettings: "'FILL' 1" }}>cloud_upload</span>
                </div>
                <h3 className="text-xl font-bold text-on-surface mb-2 font-manrope">{file ? file.name : "Drop your application here"}</h3>
                <p className="text-on-surface-variant mb-8 font-manrope">{file ? "Ready to map and analyze." : "or click to browse your local files"}</p>
                {!file && (
                  <div className="flex items-center gap-2 bg-surface-container-high px-4 py-2 rounded-full mb-4">
                    <span className="text-xs font-bold text-on-surface-variant uppercase tracking-tighter">Supported Formats:</span>
                    <span className="text-xs font-mono font-bold text-primary">.jar, .zip</span>
                  </div>
                )}
                
                {!file && (
                  <input type="file" className="absolute inset-0 w-full h-full opacity-0 cursor-pointer" accept=".jar,.zip" onChange={handleFileChange} />
                )}
                
                {file && (
                  <div className="flex gap-4 z-10 w-full md:w-auto max-w-sm flex-col md:flex-row">
                    <button onClick={startAnalysis} className="px-8 py-3 premium-gradient text-white font-bold rounded-xl shadow-lg hover:opacity-95 transition-opacity w-full text-center">Confirm Analysis</button>
                    <button onClick={() => window.location.reload()} className="px-8 py-3 bg-white text-on-surface font-bold rounded-xl hover:bg-surface-variant border border-surface-variant transition-colors w-full text-center">Cancel</button>
                  </div>
                )}
              </>
            ) : (
              <div className="w-full max-w-lg text-center z-10">
                <div className="w-20 h-20 signature-gradient rounded-full flex items-center justify-center text-white mb-6 mx-auto shadow-xl shadow-primary/20 scale-100 group-hover:scale-110 duration-150">
                  <span className="material-symbols-outlined text-4xl" style={{ fontVariationSettings: "'FILL' 1" }}>terminal</span>
                </div>
                <h3 className="text-xl font-bold text-on-surface mb-6 font-manrope">Connect GitHub Repository</h3>
                <div className="flex flex-col gap-4">
                  <div className="relative">
                    <span className="absolute left-4 top-1/2 -translate-y-1/2 material-symbols-outlined text-on-surface-variant">link</span>
                    <input 
                      type="text" 
                      placeholder="https://github.com/username/repo" 
                      className="w-full pl-12 pr-4 py-4 rounded-xl border border-outline bg-white text-on-surface focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-all font-manrope"
                      value={githubUrl}
                      onChange={(e) => setGithubUrl(e.target.value)}
                    />
                  </div>
                  
                  <div className="relative">
                    <span className="absolute left-4 top-1/2 -translate-y-1/2 material-symbols-outlined text-on-surface-variant">vpn_key</span>
                    <input 
                      type="password" 
                      placeholder="Personal Access Token (optional)" 
                      className="w-full pl-12 pr-4 py-4 rounded-xl border border-outline bg-white text-on-surface focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-all font-manrope"
                      value={token}
                      onChange={(e) => setToken(e.target.value)}
                    />
                  </div>

                  {availableBranches.length === 0 ? (
                    <button 
                      onClick={fetchBranches} 
                      disabled={!githubUrl || isFetchingBranches}
                      className="px-8 py-4 bg-surface-container-high text-primary font-bold rounded-xl shadow-sm hover:bg-surface-variant transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                    >
                      <span className="material-symbols-outlined">{isFetchingBranches ? 'sync' : 'list'}</span>
                      {isFetchingBranches ? 'Fetching Branches...' : 'Connect & List Branches'}
                    </button>
                  ) : (
                    <div className="flex flex-col gap-4 animate-[fadeIn_0.3s_ease-out]">
                      <div className="relative">
                        <span className="absolute left-4 top-1/2 -translate-y-1/2 material-symbols-outlined text-primary">account_tree</span>
                        <select 
                          className="w-full pl-12 pr-4 py-4 rounded-xl border border-primary bg-white text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20 appearance-none font-manrope font-bold cursor-pointer"
                          value={branch}
                          onChange={(e) => setBranch(e.target.value)}
                        >
                          {availableBranches.map(b => (
                            <option key={b} value={b}>{b}</option>
                          ))}
                        </select>
                        <span className="absolute right-4 top-1/2 -translate-y-1/2 material-symbols-outlined text-on-surface-variant pointer-events-none">expand_more</span>
                      </div>

                      <button 
                        onClick={startGithubAnalysis} 
                        className="px-8 py-4 premium-gradient text-white font-bold rounded-xl shadow-lg hover:opacity-95 transition-opacity flex items-center justify-center gap-2"
                      >
                        <span className="material-symbols-outlined">rocket_launch</span>
                        Start Analysis on {branch}
                      </button>
                      
                      <button 
                        onClick={() => { setAvailableBranches([]); setBranch(''); }}
                        className="text-xs font-bold text-on-surface-variant hover:text-primary transition-colors"
                      >
                        Change Repo Settings
                      </button>
                    </div>
                  )}

                  <p className="text-[10px] uppercase font-bold text-on-surface-variant opacity-50 tracking-widest mt-2">Works with Public & Private Repos</p>
                </div>
              </div>
            )}
            
            {error && (
              <div className="mt-6 flex items-center gap-2 text-error font-medium bg-error/10 px-4 py-2 rounded-lg text-sm z-10">
                <span className="material-symbols-outlined text-base">error</span>
                {error}
              </div>
            )}
          </div>
        </div>
      </section>

      <section>
        <div className="flex items-center justify-between mb-8">
          <h2 className="text-2xl font-bold text-on-surface font-manrope">Recent Scans</h2>
          <button className="text-primary font-bold text-sm hover:underline">View All</button>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 font-manrope">
          <div className="bg-surface-container-lowest p-6 rounded-xl flex items-center justify-between transition-all hover:bg-surface-container-low cursor-pointer shadow-sm border border-transparent hover:border-surface-variant">
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 bg-surface-container-low border border-surface-variant rounded-lg flex items-center justify-center text-primary">
                <span className="material-symbols-outlined">inventory_2</span>
              </div>
              <div>
                <h4 className="font-bold text-on-surface">Order-Processing-API</h4>
                <p className="text-xs text-on-surface-variant">Oct 24, 2026 • 12.4 MB</p>
              </div>
            </div>
            <div className="flex flex-col items-end">
              <span className="text-2xl font-black text-primary">P</span>
              <span className="text-[10px] font-bold text-on-surface-variant uppercase tracking-widest">GRADE</span>
            </div>
          </div>
          <div className="bg-surface-container-lowest p-6 rounded-xl flex items-center justify-between transition-all hover:bg-surface-container-low cursor-pointer shadow-sm border border-transparent hover:border-surface-variant">
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 bg-surface-container-low border border-surface-variant rounded-lg flex items-center justify-center text-primary">
                <span className="material-symbols-outlined">inventory_2</span>
              </div>
              <div>
                <h4 className="font-bold text-on-surface">Customer-Sync-Worker</h4>
                <p className="text-xs text-on-surface-variant">Oct 21, 2026 • 8.1 MB</p>
              </div>
            </div>
            <div className="flex flex-col items-end">
              <span className="text-2xl font-black text-tertiary">P</span>
              <span className="text-[10px] font-bold text-on-surface-variant uppercase tracking-widest">GRADE</span>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

function ProgressScreen({ status }) {
  return (
    <div className="max-w-6xl mx-auto grid grid-cols-12 gap-8 font-manrope animate-[fadeIn_0.5s_ease-out]">
      <div className="col-span-12 lg:col-span-4 flex flex-col gap-8">
        <div className="space-y-2">
          <h2 className="text-3xl font-extrabold tracking-tight text-on-surface">Analysis Progress</h2>
          <p className="text-on-surface-variant">Real-time inspection of your Mule application.</p>
        </div>

        <div className="bg-surface-container-lowest p-8 rounded-xl space-y-8 shadow-sm">
          <div className="flex gap-4 relative">
            <div className="absolute left-[11px] top-8 w-[2px] h-10 bg-primary/20"></div>
            <div className={`z-10 w-6 h-6 rounded-full flex items-center justify-center text-white ${status === 'uploading' ? 'bg-primary animate-pulse shadow-md' : 'bg-primary'}`}>
              <span className="material-symbols-outlined text-[16px]" style={{ fontVariationSettings: "'wght' 700" }}>{status === 'uploading' ? 'cloud_upload' : 'check'}</span>
            </div>
            <div className="flex flex-col">
              <span className="text-sm font-bold text-primary">JAR Transmission</span>
              <span className="text-xs text-outline">{status === 'uploading' ? 'Uploading...' : 'Completed'}</span>
            </div>
          </div>

          <div className="flex gap-4 relative">
            <div className="absolute left-[11px] top-8 w-[2px] h-10 bg-outline-variant/30"></div>
            <div className={`z-10 w-6 h-6 rounded-full flex items-center justify-center ${status === 'analyzing' ? 'bg-primary text-white animate-pulse shadow-md' : 'bg-surface-variant text-outline'}`}>
              <span className="material-symbols-outlined text-[16px]">{status === 'analyzing' ? 'settings_backup_restore' : 'circle'}</span>
            </div>
            <div className={`flex flex-col ${status !== 'analyzing' ? 'opacity-50' : ''}`}>
              <span className="text-sm font-bold text-on-surface">Rule Engine Analysis</span>
              {status === 'analyzing' && (
                <div className="mt-2 text-xs text-primary font-semibold flex items-center gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-primary animate-ping"></span>
                  Scanning flows...
                </div>
              )}
              {status !== 'analyzing' && <span className="text-xs text-outline">Waiting for rule sets</span>}
            </div>
          </div>

          <div className="flex gap-4">
            <div className="z-10 w-6 h-6 rounded-full bg-surface-variant flex items-center justify-center text-outline">
              <span className="material-symbols-outlined text-[16px]">circle</span>
            </div>
            <div className="flex flex-col opacity-50">
              <span className="text-sm font-medium text-on-surface">Finalizing Report</span>
              <span className="text-xs text-outline">Synthesizing findings</span>
            </div>
          </div>
        </div>
      </div>

      <div className="col-span-12 lg:col-span-8 flex flex-col gap-8">
        <div className="bg-surface-container-lowest p-12 rounded-xl flex flex-col items-center justify-center relative overflow-hidden group shadow-sm h-full min-h-[400px]">
          <div className="absolute -top-24 -right-24 w-64 h-64 bg-primary/5 rounded-full blur-3xl group-hover:bg-primary/10 transition-colors"></div>
          
          <div className="relative w-48 h-48 flex items-center justify-center">
            <svg className="w-full h-full transform -rotate-90">
              <circle className="text-surface-variant" cx="96" cy="96" fill="transparent" r="88" stroke="currentColor" strokeWidth="8"></circle>
              {status === 'analyzing' && (
                <circle className="text-primary animate-[dash_2s_ease-in-out_infinite]" cx="96" cy="96" fill="transparent" r="88" stroke="currentColor" strokeDasharray="552.92" strokeDashoffset="138.23" strokeWidth="8" style={{ strokeLinecap: 'round' }}></circle>
              )}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="material-symbols-outlined text-4xl text-primary animate-pulse">{status === 'uploading' ? 'cloud_upload' : 'search'}</span>
            </div>
          </div>

          <div className="mt-8 text-center space-y-2">
            <div className="inline-flex items-center gap-2 bg-primary-container/10 text-primary-container px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wide">
              <span className="w-2 h-2 rounded-full bg-primary animate-ping"></span>
              {status === 'uploading' ? 'Uploading' : 'Scanning'}
            </div>
            <h3 className="text-xl font-bold text-on-surface">Processing Project</h3>
            <p className="text-on-surface-variant text-sm max-w-xs mx-auto">Evaluating architecture patterns against enterprise safety standards.</p>
          </div>
        </div>
      </div>
    </div>
  );
}

function DashboardScreen({ report, scanId, setActiveTab, setSeverityFilter, setCategoryFilter }) {
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState({ step: '', count: 0, total: 0 });
  const [pdfModel, setPdfModel] = useState('claude');

  const exportPDF = async () => {
    setIsExporting(true);
    console.log("Using AI model:", pdfModel);
    
    // Filter out ignored issues before starting export
    const activeIssues = (report?.issues || []).filter(i => !i.ignored);
    setExportProgress({ step: 'Fetching AI suggestions...', count: 0, total: activeIssues.length });

    let enrichedIssues = activeIssues;

    // Call bulk AI endpoint to get fix suggestions for all issues
    try {
      setExportProgress({ step: `Running AI analysis on all issues...`, count: 0, total: enrichedIssues.length });
      const aiRes = await axios.post(`${API_BASE_URL}/analyze-all-issues`, {
        scan_id: scanId,
        model: pdfModel
      });
      if (aiRes.data.ai_enabled) {
        enrichedIssues = aiRes.data.issues.filter(i => !i.ignored);
      }
      setExportProgress({ step: 'Building PDF...', count: enrichedIssues.length, total: enrichedIssues.length });
    } catch (aiErr) {
      console.warn('AI enrichment failed, PDF will use raw issues:', aiErr);
    }

    try {
      // Initialize PDF
      const pdf = new jsPDF('p', 'mm', 'a4');
      const pageWidth = pdf.internal.pageSize.getWidth();
      const margin = 15;
      const contentWidth = pageWidth - (margin * 2);

      // --- PAGE 1: SUMMARY ---
      // Branded Header
      pdf.setFillColor(253, 81, 8); // PwC Orange
      pdf.rect(0, 0, pageWidth, 40, 'F');
      
      pdf.setTextColor(255, 255, 255);
      pdf.setFontSize(22);
      pdf.text('MuleQube AI Analyzer', margin, 20);
      
      pdf.setFontSize(10);
      pdf.text('Quality Verification & Security Audit Report', margin, 28);
      
      // Project Info Box (Use standard rect for compatibility)
      pdf.setFillColor(245, 247, 250);
      pdf.rect(margin, 50, contentWidth, 35, 'F');
      
      pdf.setTextColor(50, 50, 50);
      pdf.setFontSize(11);
      pdf.text(`Project: ${report?.project_name || 'Mule Application'}`, margin + 5, 60);
      pdf.text(`Analysis Date: ${new Date(report?.created_at || Date.now()).toLocaleString()}`, margin + 5, 68);
      pdf.text(`Scan Duration: ${report?.scan_duration || 'N/A'}s`, margin + 5, 74);
      pdf.text(`Total Issues Found: ${enrichedIssues.length}`, margin + 5, 80);

      // Compliance grade box removed per security and policy guidelines

      // Metrics Section
      pdf.setTextColor(253, 81, 8); // PwC Orange
      pdf.setFontSize(14);
      pdf.text('Code Health Metrics', margin, 100);
      pdf.line(margin, 102, margin + 40, 102);

      // --- MANUALLY DRAW METRICS CARDS ---
      const metricList = [
        { id: 'reliability', label: 'Reliability' },
        { id: 'security', label: 'Security' },
        { id: 'maintainability', label: 'Maintainability' },
        { id: 'performance', label: 'Performance' },
        { id: 'best_practices', label: 'Best Practices' },
        { id: 'error_handling', label: 'Error Handling' },
        { id: 'complexity', label: 'Complexity' }
      ];

      let mX = margin;
      let mY = 110;
      const cardW = (contentWidth - 10) / 2;
      const cardH = 25;

      metricList.forEach((m, i) => {
        const score = report?.metrics?.[m.id] ?? 0;
        const issuePercent = 100 - score;
        
        // Card Background
        pdf.setFillColor(252, 252, 252);
        pdf.setDrawColor(230, 230, 230);
        pdf.rect(mX, mY, cardW, cardH, 'FD');

        // Label
        pdf.setTextColor(100, 100, 100);
        pdf.setFontSize(8);
        pdf.text(m.label.toUpperCase(), mX + 5, mY + 8);

        // Big number: Issue Percentage
        pdf.setTextColor(183, 28, 28); // Red
        pdf.setFontSize(14);
        pdf.setFont(undefined, 'bold');
        pdf.text(`${issuePercent}% Issues`, mX + 5, mY + 16);

        // Small number: Health Score
        pdf.setTextColor(80, 80, 80);
        pdf.setFontSize(7);
        pdf.setFont(undefined, 'normal');
        pdf.text(`Overall Health: ${score}%`, mX + 5, mY + 21);

        // Progress Bar
        pdf.setFillColor(240, 240, 240);
        pdf.rect(mX + 40, mY + 13, cardW - 45, 3, 'F');
        pdf.setFillColor(183, 28, 28);
        pdf.rect(mX + 40, mY + 13, (cardW - 45) * (issuePercent / 100), 3, 'F');

        // Layout logic (2 columns)
        if (i % 2 === 0) {
          mX = margin + cardW + 10;
        } else {
          mX = margin;
          mY += cardH + 5;
        }
      });

      // --- PAGE 2+: DETAILED ISSUES ---
      pdf.addPage();
      pdf.setFillColor(253, 81, 8); // PwC Orange
      pdf.rect(0, 0, pageWidth, 20, 'F');
      pdf.setTextColor(255, 255, 255);
      pdf.setFontSize(12);
      pdf.text('Detailed Analysis Findings', margin, 13);

      let yPos = 35;
      let currentHeaderTitle = 'Detailed Analysis Findings';

      // Helper to print text line-by-line with auto page breaks
      const writeTextLines = (lines, x, startY, fontColor, fontSize, fontType = 'normal', lineHeight = 5, pageLimit = 270) => {
        let y = startY;
        pdf.setTextColor(...fontColor);
        pdf.setFontSize(fontSize);
        pdf.setFont(undefined, fontType);
        for (let idx = 0; idx < lines.length; idx++) {
          if (y > pageLimit) {
            pdf.addPage();
            pdf.setFillColor(253, 81, 8); // PwC Orange
            pdf.rect(0, 0, pageWidth, 20, 'F');
            pdf.setTextColor(255, 255, 255);
            pdf.setFontSize(12);
            pdf.text(`${currentHeaderTitle} (Continued)`, margin, 13);
            
            // Restore text styling
            pdf.setTextColor(...fontColor);
            pdf.setFontSize(fontSize);
            pdf.setFont(undefined, fontType);
            y = 35;
          }
          pdf.text(lines[idx], x, y);
          y += lineHeight;
        }
        return y;
      };

      if (enrichedIssues.length === 0) {
        pdf.setTextColor(100, 100, 100);
        pdf.text('No active issues detected in this project.', margin, yPos);
      } else {
        enrichedIssues.forEach((issue, index) => {
          // If we have less than 40mm left on the page, start on a new page to prevent header isolation
          if (yPos > 240) {
            pdf.addPage();
            pdf.setFillColor(253, 81, 8); // PwC Orange
            pdf.rect(0, 0, pageWidth, 20, 'F');
            pdf.setTextColor(255, 255, 255);
            pdf.setFontSize(12);
            pdf.text('Detailed Analysis Findings (Continued)', margin, 13);
            yPos = 35;
          }

          let sevColor = [255, 143, 0]; // Default Moderate/Warning
          const sevUpper = String(issue.severity || '').toUpperCase();
          if (sevUpper === 'HIGH' || sevUpper === 'CRITICAL') {
            sevColor = [183, 28, 28]; // Red
          } else if (sevUpper === 'LOW') {
            sevColor = [33, 150, 243]; // Blue
          }

          pdf.setFillColor(...sevColor);
          pdf.rect(margin, yPos - 4, 2, 12, 'F');

          pdf.setTextColor(0, 0, 0);
          pdf.setFontSize(10);
          pdf.setFont(undefined, 'bold');
          pdf.text(`${index + 1}. ${issue.type || 'Rule Violation'}`, margin + 5, yPos);

          pdf.setTextColor(...sevColor);
          pdf.setFontSize(8);
          pdf.text(String(issue.severity || 'UNKNOWN').toUpperCase(), pageWidth - margin - 20, yPos);
          yPos += 6;

          pdf.setTextColor(100, 100, 100);
          pdf.setFontSize(8);
          pdf.setFont(undefined, 'normal');
          pdf.text(`File: ${issue.file_path || 'Unknown File'}`, margin + 5, yPos);
          yPos += 8;

          const splitDesc = pdf.splitTextToSize(`Description: ${issue.description || 'No description provided.'}`, contentWidth - 10);
          yPos = writeTextLines(splitDesc, margin + 5, yPos, [50, 50, 50], 9, 'normal', 5, 270);
          yPos += 2;

          const splitFix = pdf.splitTextToSize(`AI Recommendation: ${issue.fix_suggestion || 'No AI suggestion generated.'}`, contentWidth - 10);
          yPos = writeTextLines(splitFix, margin + 5, yPos, [46, 125, 50], 9, 'normal', 5, 270);
          yPos += 10;

          pdf.setDrawColor(230, 230, 230);
          pdf.line(margin, yPos - 6, pageWidth - margin, yPos - 6);
        });
      }

      // --- APPEND BEST PRACTICES COMPLIANCE CHECKLIST ---
      const bestPractices = (report?.best_practices || []).filter(bp => bp.status === 'Achieved');
      if (bestPractices.length > 0) {
        currentHeaderTitle = 'MuleSoft Best Practices Compliance Audit';
        pdf.addPage();
        
        pdf.setFillColor(253, 81, 8); // PwC Orange
        pdf.rect(0, 0, pageWidth, 20, 'F');
        pdf.setTextColor(255, 255, 255);
        pdf.setFont(undefined, 'bold');
        pdf.setFontSize(12);
        pdf.text(currentHeaderTitle, margin, 13);

        let bpY = 35;

        bestPractices.forEach((bp) => {
          if (bpY > 230) {
            pdf.addPage();
            pdf.setFillColor(253, 81, 8);
            pdf.rect(0, 0, pageWidth, 20, 'F');
            pdf.setTextColor(255, 255, 255);
            pdf.setFont(undefined, 'bold');
            pdf.setFontSize(12);
            pdf.text(`${currentHeaderTitle} (Continued)`, margin, 13);
            bpY = 35;
          }

          // Green accent bar for verified achieved
          pdf.setFillColor(46, 125, 50);
          pdf.rect(margin, bpY - 4, 2, 10, 'F');

          pdf.setTextColor(0, 0, 0);
          pdf.setFontSize(10);
          pdf.setFont(undefined, 'bold');
          pdf.text(`${bp.id}: ${bp.name}`, margin + 5, bpY);
          bpY += 6;

          const metadata = getMetadata(bp.id);
          
          const splitDesc = pdf.splitTextToSize(`Description: ${bp.description || 'No description provided.'}`, contentWidth - 10);
          bpY = writeTextLines(splitDesc, margin + 5, bpY, [80, 80, 80], 8.5, 'normal', 4.5, 270);
          bpY += 2;
          
          const splitRat = pdf.splitTextToSize(`Threat Model Rationale: ${metadata.rationale}`, contentWidth - 10);
          bpY = writeTextLines(splitRat, margin + 5, bpY, [50, 50, 50], 8.5, 'normal', 4.5, 270);
          bpY += 2;
          
          const splitStd = pdf.splitTextToSize(`CoE Standard: ${metadata.coe_standard}`, contentWidth - 10);
          bpY = writeTextLines(splitStd, margin + 5, bpY, [50, 50, 50], 8.5, 'normal', 4.5, 270);
          bpY += 2;
          
          const splitStrategy = pdf.splitTextToSize(`Audit Strategy: ${metadata.audit_strategy}`, contentWidth - 10);
          bpY = writeTextLines(splitStrategy, margin + 5, bpY, [50, 50, 50], 8.5, 'normal', 4.5, 270);
          bpY += 4;

          pdf.setTextColor(46, 125, 50);
          pdf.setFontSize(8.5);
          pdf.setFont(undefined, 'bold');
          pdf.text('Verified Compliant in Files:', margin + 5, bpY);
          bpY += 5;

          if (bp.achieved_snippets && bp.achieved_snippets.length > 0) {
            bp.achieved_snippets.forEach((snippet) => {
              if (bpY > 260) {
                pdf.addPage();
                pdf.setFillColor(253, 81, 8);
                pdf.rect(0, 0, pageWidth, 20, 'F');
                pdf.setTextColor(255, 255, 255);
                pdf.setFont(undefined, 'bold');
                pdf.setFontSize(12);
                pdf.text(`${currentHeaderTitle} (Continued)`, margin, 13);
                bpY = 35;
              }
              pdf.setTextColor(80, 80, 80);
              pdf.setFontSize(8);
              pdf.setFont(undefined, 'normal');
              pdf.text(`- ${snippet.file_path}`, margin + 8, bpY);
              bpY += 4.5;
            });
          } else {
            pdf.setTextColor(120, 120, 120);
            pdf.setFontSize(8);
            pdf.setFont(undefined, 'italic');
            pdf.text('Verified via global project configurations.', margin + 8, bpY);
            bpY += 4.5;
          }

          bpY += 6;
          pdf.setDrawColor(230, 230, 230);
          pdf.line(margin, bpY - 3, pageWidth - margin, bpY - 3);
          bpY += 4;
        });
      }

      pdf.save(`MuleQube_Report_${(report?.project_name || 'Audit').replace(/[^a-z0-9]/gi, '_')}.pdf`);
    } catch (err) {
      console.error('PDF Export Error:', err);
      alert('PDF generation failed. Try again or check the console.');
    } finally {
      setIsExporting(false);
      setExportProgress({ step: '', count: 0, total: 0 });
    }
  };

  return (
    <div className="font-manrope animate-[fadeIn_0.5s_ease-out] w-full max-w-6xl mx-auto" id="report-container">

      {/* â”€â”€ PDF Export Progress Overlay â”€â”€ */}
      {isExporting && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-2xl p-10 flex flex-col items-center gap-6 w-full max-w-md mx-4">
            <div className="w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center">
              <span className="material-symbols-outlined text-primary text-3xl animate-spin">autorenew</span>
            </div>
            <div className="text-center">
              <h3 className="text-lg font-extrabold text-on-surface mb-1">Generating PDF Report</h3>
              <p className="text-sm text-on-surface-variant font-medium">{exportProgress.step || 'Initializing...'}</p>
            </div>
            <div className="w-full">
              <div className="flex justify-between text-xs font-bold text-on-surface-variant mb-2">
                <span>AI Analysis</span>
                <span>{exportProgress.total > 0 ? `${exportProgress.count}/${exportProgress.total} issues` : 'Running...'}</span>
              </div>
              <div className="w-full h-2 bg-surface-variant rounded-full overflow-hidden">
                <div
                  className="h-full bg-primary rounded-full transition-all duration-500"
                  style={{ width: exportProgress.total > 0 ? `${Math.round((exportProgress.count / exportProgress.total) * 100)}%` : '60%' }}
                />
              </div>
            </div>
            <p className="text-[10px] text-on-surface-variant opacity-60 uppercase tracking-widest">This may take a moment - AI is reviewing all issues</p>
          </div>
        </div>
      )}

      <div className="mb-10 flex flex-col md:flex-row justify-between items-start md:items-end gap-4">
        <div>
          <h1 className="text-3xl md:text-4xl font-extrabold tracking-tight mb-2 text-on-surface">{report.project_name}</h1>
          <p className="text-on-surface-variant flex items-center gap-2 text-sm font-medium">
            <span className="material-symbols-outlined text-sm">history</span>
            Last analyzed: {new Date(report.created_at).toLocaleString()}
            <span className="mx-1 opacity-40">•</span>
            <span className="material-symbols-outlined text-sm">timer</span>
            Scan time: {report.scan_duration || '7.42'}s
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3" data-html2canvas-ignore="true">
          {/* PDF Model Selector */}
          {/*
          <div className="flex items-center gap-2 bg-surface-container-low border border-surface-variant rounded-xl px-3 py-1.5">
            <span className="text-[10px] font-bold text-on-surface-variant uppercase tracking-wider">PDF Model:</span>
            <button
              onClick={() => setPdfModel('llama')}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all ${pdfModel === 'llama' ? 'bg-primary text-white' : 'text-on-surface-variant hover:text-primary'}`}
            > Llama</button>
            <button
              onClick={() => setPdfModel('claude')}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all ${pdfModel === 'claude' ? 'bg-[#D97757] text-white' : 'text-on-surface-variant hover:text-[#D97757]'}`}
            >★ Claude</button>
          </div>
          */}
          <button onClick={exportPDF} disabled={isExporting} className="flex items-center gap-2 px-4 py-2 bg-white border border-surface-variant rounded-xl text-sm font-bold hover:bg-surface-variant transition-colors text-on-surface shadow-sm disabled:opacity-50">
            <span className="material-symbols-outlined text-lg">download</span> Export PDF
          </button>
          <button onClick={() => window.location.reload()} className="flex items-center gap-2 px-6 py-2 premium-gradient text-white rounded-xl text-sm font-bold shadow-lg hover:opacity-95">
            <span className="material-symbols-outlined text-lg">play_arrow</span> Run Again
          </button>
        </div>
      </div>

      <div className="grid grid-cols-12 gap-6">
        <div className="col-span-12 lg:col-span-4 bg-surface-container-lowest rounded-[40px] p-8 flex flex-col items-center justify-center relative overflow-hidden shadow-sm border border-transparent hover:border-surface-variant transition-colors">
          <div className="absolute inset-0 opacity-5 pointer-events-none">
            <div className="w-full h-full" style={{ backgroundImage: "radial-gradient(circle at 20% 20%, #FF6B00 1px, transparent 1px)", backgroundSize: "20px 20px" }}></div>
          </div>
          <span className="text-on-surface-variant font-bold text-xs mb-4 uppercase tracking-widest">Quality Grade</span>
          <div className="relative">
            {(() => {
              const isFail = report.grade === 'F' || (report.issues_count?.high > 0);
              return (
                <span className={`text-9xl font-extrabold leading-none ${isFail ? 'text-error' : 'text-primary'}`}>
                  {isFail ? 'F' : 'P'}
                </span>
              );
            })()}
          </div>
          <span className="text-2xl font-bold text-on-surface mt-4 tracking-tight">
            {(report.grade === 'F' || report.issues_count?.high > 0) ? 'Action Required' : 'Code Passed Review'}
          </span>
          <p className="text-center text-on-surface-variant text-xs mt-4 px-6 md:px-12 font-medium leading-relaxed">
            {(report.grade === 'F' || report.issues_count?.high > 0)
              ? 'Critical or high security issues were found. Immediate remediation required to meet production standards.'
              : 'Your project passed the quality gate. No critical blockers detected across all scanned files.'}
          </p>
        </div>

        <div className="col-span-12 lg:col-span-8 grid grid-cols-3 gap-6">
          <div onClick={() => { setActiveTab('Issues'); setSeverityFilter('Critical'); }} className="bg-surface-container-lowest rounded-xl flex flex-col justify-between p-6 transition-all hover:bg-surface-container-low border-b-4 border-error/50 shadow-sm cursor-pointer group">
            <div className="flex items-center justify-between mb-4">
              <div className="w-10 h-10 rounded-full bg-error/10 flex items-center justify-center text-error group-hover:scale-110 transition-transform">
                <span className="material-symbols-outlined" style={{ fontVariationSettings: "'FILL' 1" }}>error</span>
              </div>
              <span className="text-[10px] font-black text-error uppercase tracking-widest">Critical</span>
            </div>
            <div>
              <div className="text-4xl font-extrabold text-on-surface tracking-tight">{report.issues?.filter(i => (i.severity === 'High' || i.severity === 'Critical') && !i.ignored).length ?? report.issues_count?.high ?? 0}</div>
              <div className="text-xs font-bold text-on-surface-variant uppercase mt-1">High Issues Found</div>
            </div>
          </div>
          
          <div onClick={() => { setActiveTab('Issues'); setSeverityFilter('Moderate'); }} className="bg-surface-container-lowest rounded-xl flex flex-col justify-between p-6 transition-all hover:bg-surface-container-low border-b-4 border-tertiary/50 shadow-sm cursor-pointer group">
            <div className="flex items-center justify-between mb-4">
              <div className="w-10 h-10 rounded-full bg-tertiary/10 flex items-center justify-center text-tertiary group-hover:scale-110 transition-transform">
                <span className="material-symbols-outlined" style={{ fontVariationSettings: "'FILL' 1" }}>warning</span>
              </div>
              <span className="text-[10px] font-black text-tertiary uppercase tracking-widest">Moderate</span>
            </div>
            <div>
              <div className="text-4xl font-extrabold text-on-surface tracking-tight">{report.issues?.filter(i => (i.severity === 'Medium' || i.severity === 'Moderate' || i.severity === 'Warning') && !i.ignored).length ?? report.issues_count?.medium ?? 0}</div>
              <div className="text-xs font-bold text-on-surface-variant uppercase mt-1">Medium Issues Found</div>
            </div>
          </div>

          <div onClick={() => { setActiveTab('Issues'); setSeverityFilter('Low'); }} className="bg-surface-container-lowest rounded-xl flex flex-col justify-between p-6 transition-all hover:bg-surface-container-low border-b-4 border-primary/50 shadow-sm cursor-pointer group">
            <div className="flex items-center justify-between mb-4">
              <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center text-primary group-hover:scale-110 transition-transform">
                <span className="material-symbols-outlined" style={{ fontVariationSettings: "'FILL' 1" }}>info</span>
              </div>
              <span className="text-[10px] font-black text-primary uppercase tracking-widest">Minor</span>
            </div>
            <div>
              <div className="text-4xl font-extrabold text-on-surface tracking-tight">{report.issues?.filter(i => i.severity === 'Low' && !i.ignored).length ?? report.issues_count?.low ?? 0}</div>
              <div className="text-xs font-bold text-on-surface-variant uppercase mt-1">Low Issues Found</div>
            </div>
          </div>

          <div className="col-span-3 bg-surface-container-lowest rounded-xl p-8 shadow-sm">
            <div className="flex justify-between items-center mb-6">
              <h3 className="text-xl font-bold tracking-tight text-on-surface">Recent Findings</h3>
              <a onClick={() => { setActiveTab('Issues'); setSeverityFilter('All'); }} className="text-primary text-xs font-bold flex items-center gap-1 hover:underline cursor-pointer uppercase tracking-wide">
                View all <span className="material-symbols-outlined text-sm">arrow_forward</span>
              </a>
            </div>
            <div className="space-y-3">
              {(report?.issues || []).filter(i => !i.ignored).slice(0, 3).map((issue, idx) => {
                const colorClass = issue.severity === 'High' ? 'bg-error' : issue.severity === 'Medium' ? 'bg-tertiary' : 'bg-primary';
                const textClass = issue.severity === 'High' ? 'text-error' : issue.severity === 'Medium' ? 'text-tertiary' : 'text-primary';
                const borderClass = issue.severity === 'High' ? 'border-error/50' : issue.severity === 'Medium' ? 'border-tertiary/50' : 'border-primary/50';
                
                return (
                  <div key={idx} className="group flex items-start gap-4 p-4 rounded-xl hover:bg-surface-container transition-colors cursor-pointer border border-transparent hover:border-surface-variant">
                    <div className={`w-1.5 h-10 ${colorClass} rounded-full mt-1.5`}></div>
                    <div className="flex-1">
                      <div className="flex items-center gap-3 mb-1.5">
                        <span className="code-font text-[11px] font-bold text-on-surface px-2 py-0.5 bg-surface-container-high rounded border border-outline-variant/30 truncate max-w-[200px]" title={issue.file_path}>{issue.file_path.split('\\').pop().split('/').pop() || 'file'}</span>
                        <span className={`text-[9px] uppercase font-black ${textClass} border ${borderClass} px-1.5 py-0.5 rounded opacity-80`}>{issue.type || 'vulnerability'}</span>
                      </div>
                      <p className="text-sm text-on-surface font-medium max-w-sm truncate">{issue.description}</p>
                    </div>
                    <span className="material-symbols-outlined text-on-surface-variant opacity-0 group-hover:opacity-100 transition-opacity self-center">open_in_new</span>
                  </div>
                );
              })}
              {(!report?.issues || report.issues.filter(i => !i.ignored).length === 0) && (
                <div className="text-sm font-medium text-on-surface-variant text-center p-4">No recent findings found.</div>
              )}
            </div>
          </div>
        </div>

        {/* â”€â”€ Health Score Banner â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */}
        <div className="col-span-12 bg-primary/5 border border-primary/20 rounded-xl px-6 py-4 flex items-start gap-3">
          <span className="material-symbols-outlined text-primary mt-0.5" style={{ fontVariationSettings: "'FILL' 1" }}>info</span>
          <div>
            <p className="text-sm font-bold text-on-surface">How to read these scores</p>
            <p className="text-xs text-on-surface-variant mt-0.5">
              Each percentage below is a <strong>Health Score</strong> â€” it shows how much of that category is <strong>issue-free</strong>.
              Example: <strong>65% Security</strong> means <span className="text-primary font-bold">65% is clean</span>, while <span className="text-error font-bold">35% has violations</span>.
              Higher is always better.
            </p>
          </div>
        </div>

        {/* â”€â”€ Metric Cards â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */}
        <div id="metrics-grid" className="col-span-12 grid grid-cols-2 md:grid-cols-4 gap-6 mt-2">

          {[
            { id: 'Reliability', label: 'Reliability', icon: 'verified', color: 'primary', good: 'healthy', bad: 'issues', desc: 'How likely is your code to crash or have bugs while it is running?' },
            { id: 'Security', label: 'Security', icon: 'shield', color: 'error', good: 'healthy', bad: 'issues', desc: 'Does the code have any holes that hackers could use to steal your data?' },
            { id: 'Maintainability', label: 'Maintainability', icon: 'handyman', color: 'tertiary', good: 'clean code', bad: 'code smells', desc: 'Is the code easy for another developer to read and fix in the future?' },
            { id: 'Performance', label: 'Performance', icon: 'speed', color: 'primary', good: 'optimized', bad: 'issues', desc: 'Does the code run fast, or will it slow down your system when busy?' },
            { id: 'Best Practices', label: 'Best Practices', icon: 'workspace_premium', color: 'primary', good: 'compliant', bad: 'gaps', desc: 'Does the code follow the standard "golden rules" for building MuleSoft apps?' },
            { id: 'Error Handling', label: 'Error Handling', icon: 'crisis_alert', color: 'tertiary', good: 'handled', bad: 'unhandled', desc: 'If something goes wrong, does the code handle it or just fail?' },
            { id: 'Complexity', label: 'Complexity', icon: 'account_tree', color: 'outline', good: 'simple', bad: 'complex', desc: 'Is the logic simple and clean, or is it too messy and hard to follow?' }
          ].map(metric => {
            const score = report.metrics?.[metric.id.toLowerCase().replace(' ', '_')] ?? 0;
            const issueCount = (report.issues || []).filter(i => i.category === metric.id).length;
            const colorMap = {
              primary: { text: 'text-primary', border: 'hover:border-primary/30', bg: 'bg-primary' },
              error: { text: 'text-error', border: 'hover:border-error/30', bg: 'bg-error' },
              tertiary: { text: 'text-tertiary', border: 'hover:border-tertiary/30', bg: 'bg-tertiary' },
              outline: { text: 'text-on-surface-variant', border: 'hover:border-outline/30', bg: 'bg-outline' }
            };
            const c = colorMap[metric.color];
            
            return (
              <div key={metric.id} onClick={() => { setActiveTab('Issues'); setCategoryFilter(metric.id); }} className="relative group">
                
                {/* â”€â”€ Tooltip (Outside clipped area) â”€â”€ */}
                <div className="absolute -top-20 left-1/2 -translate-x-1/2 w-64 bg-slate-900 text-white p-4 rounded-2xl text-sm text-center opacity-0 group-hover:opacity-100 transition-all duration-300 pointer-events-none z-50 shadow-2xl font-bold translate-y-2 group-hover:translate-y-0 backdrop-blur-md border border-white/10 leading-relaxed">
                  {metric.desc}
                  <div className="absolute bottom-[-6px] left-1/2 -translate-x-1/2 w-3 h-3 bg-slate-900 rotate-45"></div>
                </div>

                {/* â”€â”€ Card Body (Clipped area) â”€â”€ */}
                <div className={`relative bg-white/40 backdrop-blur-xl rounded-3xl p-6 h-full flex flex-col gap-4 shadow-[0_8px_32px_rgba(0,0,0,0.05)] hover:-translate-y-2 transition-all duration-500 cursor-pointer border border-white/60 hover:shadow-xl overflow-hidden`}>
                  
                  {/* â”€â”€ Background Glow Decor â”€â”€ */}
                  <div className={`absolute -right-4 -top-4 w-24 h-24 rounded-full blur-3xl opacity-20 group-hover:opacity-40 transition-opacity ${c.bg}`}></div>
                  
                  <div className="flex justify-between items-center relative z-10">
                    <div className={`w-12 h-12 rounded-2xl ${c.bg} flex items-center justify-center text-white shadow-lg group-hover:rotate-12 transition-transform duration-500`}>
                      <span className="material-symbols-outlined text-2xl" style={{ fontVariationSettings: "'FILL' 1" }}>{metric.icon}</span>
                    </div>
                    <span className="text-[10px] font-black uppercase tracking-[0.2em] text-on-surface-variant/60">{metric.label}</span>
                  </div>

                  <div className="relative z-10">
                    <div className="text-5xl font-black text-on-surface tracking-tighter flex items-baseline gap-2">
                      {issueCount}
                      <span className="text-xs font-black text-on-surface-variant/40 uppercase tracking-widest">Issues</span>
                    </div>
                  </div>

                  <div className="mt-auto relative z-10 space-y-3">
                    <div className="flex justify-between items-end">
                      <div className="flex flex-col">
                        <span className="text-[10px] font-bold text-on-surface-variant uppercase opacity-50">Health Score</span>
                        <span className={`text-xl font-black ${c.text}`}>{score}%</span>
                      </div>
                      <span className="text-[10px] font-bold text-on-surface-variant opacity-40 uppercase">{metric.good}</span>
                    </div>
                    
                    <div className="w-full h-3 bg-black/5 rounded-full p-0.5 overflow-hidden">
                      <div className={`h-full ${c.bg} rounded-full transition-all duration-1000 ease-out relative shadow-[0_0_10px_rgba(0,0,0,0.1)]`} style={{ width: `${score}%` }}>
                        <div className="absolute inset-0 bg-gradient-to-r from-white/20 to-transparent"></div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <div className="col-span-12 bg-white rounded-xl p-8 flex flex-col md:flex-row items-center justify-between gap-12 mt-4 relative overflow-hidden shadow-sm border border-surface-variant">
          <div className="flex-1 z-10 text-on-surface pl-4">
            <h4 className="text-2xl font-extrabold mb-3 font-manrope">Architecture Insights</h4>
            <p className="text-on-surface-variant text-sm font-medium leading-relaxed max-w-lg">
              Automatic scanning has processed Mule flows across the codebase. The layer exhibits high cohesion but moderate coupling. Deep dive into the integration layer to optimize the flow.
            </p>
          </div>
          <div className="w-full md:w-80 h-40 bg-surface-container-low rounded-xl shadow-[inset_0_2px_4px_rgba(0,0,0,0.06)] relative z-10 flex items-center justify-center p-4 overflow-hidden border border-outline-variant/20 ml-auto">
            <div className="absolute inset-0 bg-gradient-to-br from-primary/5 to-transparent"></div>
            <div className="grid grid-cols-5 gap-3 opacity-40">
               {[...Array(15)].map((_, i) => <div key={i} className="w-3 h-3 rounded bg-primary animate-pulse" style={{animationDelay: `${i*150}ms`}}></div>)}
            </div>
          </div>
          <div className="absolute right-0 top-0 w-1/3 h-full bg-primary-container/5 -skew-x-12 translate-x-1/2"></div>
        </div>
      </div>
    </div>
  );
}

function IssuesScreen({ report, scanId, severityFilter, setSeverityFilter, categoryFilter, setCategoryFilter, onReportUpdate }) {
  const [selectedFile, setSelectedFile] = useState('all');
  // aiSuggestions[issueGlobalIndex] = { llama: { loading, text }, claude: { loading, text } }
  const [aiSuggestions, setAiSuggestions] = useState({});

  const issues = report?.issues || [];
  const activeIssues = issues.filter(i => !i.ignored);
  const filePaths = Array.from(new Set(issues.filter(i => i.file_path).map(i => i.file_path)));

  let fileFilteredIssues = selectedFile === 'all'
    ? issues
    : issues.filter(i => i.file_path === selectedFile);

  const finalFilteredIssues = fileFilteredIssues.filter(i => {
    let sevMatch = false;
    if (severityFilter === 'All') {
      sevMatch = true;
    } else if (severityFilter === 'Critical') {
      sevMatch = i.severity === 'Critical' || i.severity === 'High';
    } else if (severityFilter === 'Warning') {
      sevMatch = i.severity === 'Warning';
    } else if (severityFilter === 'Moderate') {
      sevMatch = i.severity === 'Moderate' || i.severity === 'Medium';
    } else if (severityFilter === 'Low') {
      sevMatch = i.severity === 'Low';
    }

    const catMatch = categoryFilter === 'All' || i.category === categoryFilter;
    return sevMatch && catMatch;
  });

  const totalIssuesCount = activeIssues.length;

  const updateIssueOnBackend = async (updatedIssues) => {
    try {
      const res = await axios.post(`${API_BASE_URL}/report/${scanId}/issues`, {
        issues: updatedIssues
      });
      if (res.data.status === 'success') {
        onReportUpdate({
          ...report,
          issues: updatedIssues,
          metrics: res.data.metrics,
          grade: res.data.grade,
          issues_count: res.data.issues_count,
          best_practices: res.data.best_practices
        });
      }
    } catch (err) {
      console.error("Failed to update issue on backend:", err);
      alert("Error: Could not save changes to backend server.");
    }
  };

  const updateSeverity = (globalIdx, newSeverity) => {
    const updated = report.issues.map((issue, idx) => {
      if (idx === globalIdx) {
        return { ...issue, severity: newSeverity };
      }
      return issue;
    });
    updateIssueOnBackend(updated);
  };

  const toggleIgnore = (globalIdx) => {
    const updated = report.issues.map((issue, idx) => {
      if (idx === globalIdx) {
        return { ...issue, ignored: !issue.ignored };
      }
      return issue;
    });
    updateIssueOnBackend(updated);
  };

  const askModel = async (globalIdx, issue, model) => {
    // Mark loading
    setAiSuggestions(prev => ({
      ...prev,
      [globalIdx]: {
        ...prev[globalIdx],
        [model]: { loading: true, text: null }
      }
    }));
    try {
      const res = await axios.post(`${API_BASE_URL}/analyze-issue`, {
        scan_id: scanId,
        issue_index: globalIdx,
        model: model,
        issue_description: issue.description,
        file_path: issue.file_path || '',
        severity: issue.severity || 'Medium',
        category: issue.category || 'General'
      });
      setAiSuggestions(prev => ({
        ...prev,
        [globalIdx]: {
          ...prev[globalIdx],
          [model]: { loading: false, text: res.data.fix_suggestion, ragRulesUsed: res.data.rag_rules_used || 0 }
        }
      }));
    } catch (err) {
      setAiSuggestions(prev => ({
        ...prev,
        [globalIdx]: {
          ...prev[globalIdx],
          [model]: { loading: false, text: `Error: ${err.response?.data?.detail || 'AI call failed. Check your API keys and server.'}` }
        }
      }));
    }
  };

  // Renders AI suggestion text with code block support
  const renderAISuggestion = (text) => {
    if (!text) return null;
    const parts = [];
    const codeBlockRegex = /```(\w*)\n?([\s\S]*?)```/g;
    let lastIndex = 0;
    let match;
    let key = 0;
    while ((match = codeBlockRegex.exec(text)) !== null) {
      if (match.index > lastIndex) {
        const prose = text.slice(lastIndex, match.index);
        parts.push(
          <div key={key++} className="prose-section">
            {prose.split('\n').map((line, i) => {
              if (line.startsWith('## ') || line.startsWith('**') && line.endsWith('**')) {
                return <div key={i} className="text-xs font-black text-primary uppercase tracking-wider mt-3 mb-1">{line.replace(/^##\s*/, '').replace(/\*\*/g, '')}</div>;
              }
              if (line.startsWith('# ')) {
                return <div key={i} className="text-sm font-black text-on-surface uppercase tracking-wide mt-3 mb-1">{line.replace(/^#\s*/, '')}</div>;
              }
              if (line.startsWith('- ') || line.startsWith('* ')) {
                return <div key={i} className="text-xs text-on-surface-variant pl-3 py-0.5 flex gap-2"><span className="text-primary">•</span><span>{line.slice(2)}</span></div>;
              }
              if (line.match(/^\d+\./)) {
                return <div key={i} className="text-xs text-on-surface-variant py-0.5">{line}</div>;
              }
              if (line.trim() === '') return <div key={i} className="h-1" />;
              return <div key={i} className="text-xs text-on-surface-variant leading-relaxed py-0.5">{line.replace(/\*\*([^*]+)\*\*/g, '$1')}</div>;
            })}
          </div>
        );
      }
      const lang = match[1] || '';
      const code = match[2].trim();
      const langLabel = lang === 'xml' ? 'XML/Mule Config' : lang === 'dwl' || lang === 'dataweave' ? 'DataWeave' : lang === 'yaml' ? 'YAML' : lang ? lang.toUpperCase() : 'Code';
      parts.push(
        <div key={key++} className="mt-3 mb-3 border border-slate-200/80 rounded-2xl overflow-hidden shadow-sm animate-[fadeIn_0.2s_ease-out]">
          <div className="flex items-center justify-between bg-slate-50 border-b border-slate-200/60 px-4 py-2">
            <span className="text-[10px] font-mono font-bold text-slate-500 uppercase tracking-widest">{langLabel}</span>
            <button
              onClick={() => navigator.clipboard.writeText(code)}
              className="text-[10px] text-slate-500 hover:text-slate-800 flex items-center gap-1 transition-colors bg-white hover:bg-slate-100 border border-slate-200 px-2 py-0.5 rounded cursor-pointer font-bold"
            >
              <span className="material-symbols-outlined text-[12px]">content_copy</span>
              Copy
            </button>
          </div>
          <pre 
            className="bg-white px-4 py-3.5 overflow-x-auto text-[11px] font-mono text-slate-800 leading-relaxed whitespace-pre-wrap break-words max-h-80 overflow-y-auto select-text"
            dangerouslySetInnerHTML={{ __html: highlightCode(code, lang) }}
          />
        </div>
      );
      lastIndex = match.index + match[0].length;
    }
    if (lastIndex < text.length) {
      const remaining = text.slice(lastIndex);
      parts.push(
        <div key={key++} className="prose-section">
          {remaining.split('\n').map((line, i) => {
            if (line.startsWith('## ') || (line.startsWith('**') && line.endsWith('**'))) {
              return <div key={i} className="text-xs font-black text-primary uppercase tracking-wider mt-3 mb-1">{line.replace(/^##\s*/, '').replace(/\*\*/g, '')}</div>;
            }
            if (line.startsWith('# ')) {
              return <div key={i} className="text-sm font-black text-on-surface uppercase tracking-wide mt-3 mb-1">{line.replace(/^#\s*/, '')}</div>;
            }
            if (line.startsWith('- ') || line.startsWith('* ')) {
              return <div key={i} className="text-xs text-on-surface-variant pl-3 py-0.5 flex gap-2"><span className="text-primary">•</span><span>{line.slice(2)}</span></div>;
            }
            if (line.trim() === '') return <div key={i} className="h-1" />;
            return <div key={i} className="text-xs text-on-surface-variant leading-relaxed py-0.5">{line.replace(/\*\*([^*]+)\*\*/g, '$1')}</div>;
          })}
        </div>
      );
    }
    return <div className="space-y-1">{parts}</div>;
  };

  return (
    <div className="flex flex-col lg:flex-row h-full w-full animate-[fadeIn_0.5s_ease-out]">
      {/* File Tree */}
      <section className="bg-surface-container-low p-4 flex-shrink-0 w-full lg:w-80 lg:border-r border-surface-variant h-auto lg:h-full">
        <div className="bg-surface-container-lowest rounded-xl p-4 transition-all w-full max-h-64 lg:max-h-full overflow-y-auto h-full shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-primary">folder_open</span>
              <h3 className="font-headline font-bold text-lg">Project Explorer</h3>
            </div>
            <span className="text-xs font-label text-on-surface-variant font-medium bg-surface-container px-2 py-1 rounded">{totalIssuesCount} active issues</span>
          </div>
          <div className="space-y-1">
            <div onClick={() => setSelectedFile('all')} className={`flex items-center py-2 px-3 group cursor-pointer relative rounded-lg border-l-4 ${selectedFile === 'all' ? 'bg-primary/5 border-primary' : 'border-transparent hover:bg-surface-container-low'}`}>
              <span className={`material-symbols-outlined text-sm mr-2 ${selectedFile === 'all' ? 'text-primary' : 'text-on-surface-variant'}`} style={{ fontVariationSettings: selectedFile === 'all' ? "'FILL' 1" : undefined }}>account_tree</span>
              <span className={`text-sm ${selectedFile === 'all' ? 'font-bold text-primary' : 'font-medium text-on-surface-variant group-hover:text-primary transition-colors'} truncate`}>All Files</span>
              <div className="ml-auto flex items-center gap-2 pl-4">
                <span className="text-xs font-mono font-bold text-on-surface-variant opacity-70">{totalIssuesCount}</span>
              </div>
            </div>
            {filePaths.map(filePath => {
              const fileCount = issues.filter(i => i.file_path === filePath && !i.ignored).length;
              const hasHigh = issues.some(i => i.file_path === filePath && (i.severity === 'High' || i.severity === 'Critical') && !i.ignored);
              const isSelected = selectedFile === filePath;
              return (
                <div key={filePath} onClick={() => setSelectedFile(filePath)} className={`flex items-center py-2 px-3 group cursor-pointer relative rounded-lg border-l-4 ${isSelected ? 'bg-primary/5 border-primary' : 'border-transparent hover:bg-surface-container-low'}`}>
                  <span className={`material-symbols-outlined text-sm mr-2 ${isSelected ? 'text-primary' : 'text-on-surface-variant'}`} style={{ fontVariationSettings: isSelected ? "'FILL' 1" : undefined }}>description</span>
                  <span className={`text-sm ${isSelected ? 'font-bold text-primary' : 'font-medium text-on-surface-variant group-hover:text-primary transition-colors'} truncate`} title={filePath}>
                    {filePath.split('\\').pop().split('/').pop() || filePath}
                  </span>
                  <div className="ml-auto flex items-center gap-2 pl-4">
                    <span className="text-xs font-mono font-bold text-on-surface-variant opacity-70">{fileCount}</span>
                    {hasHigh && <span className="h-2 w-2 rounded-full bg-error animate-pulse shadow-[0_0_8px_rgba(186,26,26,0.6)]"></span>}
                  </div>
                </div>
              );
            })}
            {filePaths.length === 0 && (
              <div className="text-sm font-medium text-on-surface-variant">No files with issues found.</div>
            )}
          </div>
        </div>
      </section>

      {/* Issues List */}
      <section className="flex-1 overflow-hidden flex flex-col bg-surface-container-lowest relative">
        {/* Toolbar */}
        <div className="bg-surface-container-low flex flex-wrap items-center px-4 py-2 min-h-12 border-b border-surface-variant flex-shrink-0 gap-2">
          <div className="flex items-center gap-2 bg-surface-container-lowest px-4 py-1.5 h-full border-b-2 border-primary">
            <span className="material-symbols-outlined text-primary text-sm">code</span>
            <span className="text-xs font-mono text-on-surface font-bold truncate max-w-[300px]">
              {selectedFile === 'all' ? 'All Files' : selectedFile ? selectedFile.split('\\').pop().split('/').pop() : 'Select a file'}
            </span>
          </div>

          <div className="flex items-center gap-2 ml-4">
            {['All', 'Critical', 'Warning', 'Moderate', 'Low'].map(sev => (
              <button
                key={sev}
                onClick={() => setSeverityFilter(sev)}
                className={`px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider transition-colors border ${
                  severityFilter === sev
                    ? (sev === 'Critical' ? 'bg-error text-white border-error' : (sev === 'Warning' || sev === 'Moderate') ? 'bg-tertiary text-white border-tertiary' : sev === 'Low' ? 'bg-primary text-white border-primary' : 'bg-surface-variant text-on-surface border-surface-variant')
                    : 'bg-transparent text-on-surface-variant border-outline-variant hover:border-primary hover:text-primary'
                }`}
              >{sev}</button>
            ))}
          </div>

          <div className="h-6 w-[1px] bg-outline-variant/30 ml-2"></div>

          <div className="flex items-center gap-2 ml-2">
            {['All', 'Reliability', 'Security', 'Maintainability', 'Performance', 'Best Practices', 'Error Handling', 'Complexity', 'Duplication'].map(cat => (
              <button
                key={cat}
                onClick={() => setCategoryFilter(cat)}
                className={`px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider transition-colors border ${
                  categoryFilter === cat
                    ? 'bg-primary-container text-primary border-primary'
                    : 'bg-transparent text-on-surface-variant border-outline-variant hover:border-primary hover:text-primary'
                }`}
              >{cat}</button>
            ))}
          </div>

          <div className="ml-auto flex items-center gap-4">
            <span className="text-[10px] font-mono text-on-surface-variant uppercase tracking-widest flex items-center gap-1">
              <span className="bg-surface-variant text-on-surface-variant px-2 py-0.5 rounded font-bold">{finalFilteredIssues.length}</span> Issues
            </span>
          </div>
        </div>

        {/* Issue Cards */}
        <div className="flex-1 overflow-auto code-scrollbar relative flex flex-col bg-surface-container-lowest">
          {finalFilteredIssues.length === 0 ? (
            <div className="w-full flex-1 flex flex-col items-center justify-center gap-4 text-on-surface-variant py-20 pb-[100px]">
              <span className="material-symbols-outlined text-6xl opacity-20">check_circle</span>
              <div className="font-mono text-sm text-center font-bold">No issues match the current filter.</div>
            </div>
          ) : (
            <div className="w-full flex flex-col px-8 py-6 gap-4 relative max-w-4xl mx-auto pb-24">
              {finalFilteredIssues.map((issue, idx) => {
                // Map to original global index for stable AI state keys
                const globalIdx = issues.indexOf(issue);
                const ai = aiSuggestions[globalIdx] || {};
                const llamaState = ai.llama || { loading: false, text: null };
                const claudeState = ai.claude || { loading: false, text: null };
                const hasBoth = llamaState.text && claudeState.text;
                const hasEither = llamaState.text || claudeState.text;

                const isIgnored = issue.ignored;
                const colorClass = isIgnored
                  ? 'bg-surface-container-low/40 border-outline-variant opacity-60'
                  : (issue.severity === 'High' || issue.severity === 'Critical')
                  ? 'bg-error-container/20 border-error'
                  : (issue.severity === 'Medium' || issue.severity === 'Moderate' || issue.severity === 'Warning')
                  ? 'bg-tertiary-container/20 border-tertiary'
                  : 'bg-primary-container/20 border-primary';

                const textColor = isIgnored
                  ? 'text-on-surface-variant'
                  : (issue.severity === 'High' || issue.severity === 'Critical')
                  ? 'text-error'
                  : (issue.severity === 'Medium' || issue.severity === 'Moderate' || issue.severity === 'Warning')
                  ? 'text-tertiary'
                  : 'text-primary';

                return (
                  <div key={globalIdx} className={`relative -mx-2 px-6 py-4 ${colorClass} border-l-4 rounded-r-lg transition-shadow hover:shadow-md`}>
                    {/* Issue Header */}
                    <div className="flex gap-4">
                      <span className={`material-symbols-outlined ${textColor} text-2xl flex-shrink-0`} style={{ fontVariationSettings: "'FILL' 1" }}>report</span>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between flex-wrap gap-2 mb-1">
                          <h4 className={`font-headline font-extrabold ${textColor} text-xs uppercase tracking-tight break-words`}>
                            {issue.severity} Severity • {issue.category} • {issue.type || 'Issue'}
                            {isIgnored && (
                              <span className="ml-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-widest bg-outline-variant text-on-surface-variant">
                                <span className="material-symbols-outlined text-[10px]" style={{ fontVariationSettings: "'FILL' 1" }}>visibility_off</span> Ignored
                              </span>
                            )}
                          </h4>
                          
                          {/* Severity Selection Dropdown */}
                          <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                            <span className="text-[10px] font-bold text-on-surface-variant uppercase tracking-wider">Change Severity:</span>
                            <select
                              value={issue.severity}
                              onChange={(e) => updateSeverity(globalIdx, e.target.value)}
                              className="bg-white hover:bg-surface-container border border-outline-variant rounded-lg text-[11px] font-bold px-2 py-0.5 text-on-surface focus:outline-none focus:ring-1 focus:ring-primary cursor-pointer transition-colors shadow-sm"
                            >
                              <option value="Critical">Critical</option>
                              <option value="Warning">Warning</option>
                              <option value="Moderate">Moderate</option>
                              <option value="Low">Low</option>
                              {/* Keep older values in option list if present */}
                              {issue.severity === 'High' && <option value="High">High</option>}
                              {issue.severity === 'Medium' && <option value="Medium">Medium</option>}
                            </select>
                          </div>
                        </div>
                        <div className="text-on-surface-variant font-mono text-[10px] pb-2 break-words font-semibold">{issue.file_path}</div>
                        <h3 className="text-on-surface font-body text-base font-bold mb-3 break-words">{issue.description}</h3>

                        {/* AI Action Buttons */}
                        <div className="flex flex-wrap gap-2 mt-2">
                          <button
                            onClick={() => { console.log("Using model: claude"); askModel(globalIdx, issue, 'claude'); }}
                            disabled={claudeState.loading || isIgnored}
                            className={`flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-lg border transition-all
                              ${claudeState.text
                                ? 'bg-primary text-white border-primary shadow-md'
                                : 'bg-primary/10 text-primary border-primary/30 hover:bg-primary/20'}
                              disabled:opacity-60 disabled:cursor-not-allowed`}
                          >
                            {claudeState.loading
                              ? <span className="material-symbols-outlined text-[14px] animate-spin">autorenew</span>
                              : <span className="material-symbols-outlined text-[14px]">psychology</span>}
                            {claudeState.loading ? 'Asking AI...' : claudeState.text ? 'Done - AI' : 'Ask AI'}
                          </button>

                          {/* Ignore / Undo Ignore Button */}
                          <button
                            onClick={() => toggleIgnore(globalIdx)}
                            className={`flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-lg border transition-all
                              ${isIgnored
                                ? 'bg-surface-container-high text-on-surface-variant border-outline-variant hover:bg-surface-variant'
                                : 'bg-transparent text-on-surface-variant border-outline-variant hover:bg-surface-variant hover:text-error hover:border-error/30'}`}
                          >
                            <span className="material-symbols-outlined text-[14px]">
                              {isIgnored ? 'undo' : 'visibility_off'}
                            </span>
                            {isIgnored ? 'Undo Ignore' : 'Ignore'}
                          </button>
                        </div>

                        {/* AI Suggestion Panel - inline expand */}
                        {hasEither && (
                          <div className={`mt-4 animate-[fadeIn_0.3s_ease-out] ${hasBoth ? 'grid grid-cols-1 md:grid-cols-2 gap-3' : ''}`}>
                            {claudeState.text && (
                              <div className="bg-primary/5 border border-primary/20 rounded-xl p-4">
                                <div className="flex items-center justify-between gap-2 mb-3">
                                  <div className="flex items-center gap-2">
                                    <span className="material-symbols-outlined text-sm text-primary">psychology</span>
                                    <span className="text-xs font-black text-primary uppercase tracking-wider">AI Suggestion</span>
                                  </div>
                                  {claudeState.ragRulesUsed > 0 && (
                                    <span className="text-[9px] bg-primary/10 text-primary px-2 py-0.5 rounded-full font-bold uppercase tracking-widest">
                                      {claudeState.ragRulesUsed} Vector DB Rules
                                    </span>
                                  )}
                                </div>
                                <div className="text-on-surface-variant leading-relaxed overflow-x-auto max-h-[500px] overflow-y-auto">
                                  {renderAISuggestion(claudeState.text)}
                                </div>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

const RULE_METADATA = {
  "BP-00001": {
    rationale: "Storing plaintext credentials in application source files exposes them to unauthorized repository readers and increases security risks of credential theft.",
    coe_standard: "All passwords, user credentials, certificates, and API tokens must be externalized using runtime property configuration placeholders.",
    audit_strategy: "Inspect connector settings for hardcoded connection values and ensure that attributes use ${prop.key} syntax."
  },
  "BP-00002": {
    rationale: "Standard property files store data in plaintext. Sensitive properties must be encrypted at rest in repositories to protect access secrets.",
    coe_standard: "Application configurations must utilize the Secure Configuration Properties tool using strong algorithms (e.g., Blowfish or AES) and externalized decryption keys.",
    audit_strategy: "Check for the presence of <secure-properties:config> and verify references to secure property namespaces."
  },
  "BP-00003": {
    rationale: "Unhandled errors crash execution or output raw stack traces, leaking system internals to users and violating security best practices.",
    coe_standard: "Every application must define a centralized global error handler referencing reusable on-error-propagate and on-error-continue strategies.",
    audit_strategy: "Look for a parent <error-handler> declared as the default error handler inside application configurations."
  },
  "BP-00004": {
    rationale: "Direct string interpolation or concatenation in query execution statements allows SQL injection attacks, exposing database backends.",
    coe_standard: "All database queries, updates, and Salesforce SOQL selections must utilize parameterized inputs or parameterized DataWeave bindings.",
    audit_strategy: "Review database connector elements for dynamic queries built using string concatenation in DataWeave."
  },
  "BP-00005": {
    rationale: "Logging personally identifiable information (PII) or sensitive health/financial data violates compliance rules (GDPR, HIPAA, PCI-DSS).",
    coe_standard: "Logging utilities must implement pattern regex replacements or layout mask filters in log4j2.xml to automatically scrub sensitive keys.",
    audit_strategy: "Check if the project contains a log4j2.xml file, and audit its layout configs for regex matching or custom masking."
  },
  "BP-00006": {
    rationale: "Downstream dependencies fail transiently. Lack of reconnection strategies causes API clients to fail immediately instead of retrying.",
    coe_standard: "All outbound system connections (HTTP, DB, Salesforce, JMS, SFTP) must configure explicit retry limits or permanent reconnect-forever parameters.",
    audit_strategy: "Inspect <http:request-config>, <db:config>, etc., and verify the inclusion of <reconnection> child components."
  },
  "BP-00007": {
    rationale: "Manual endpoint routing is error-prone. Standardizing on APIKit Router guarantees automatic contract enforcement and request schema validation.",
    coe_standard: "Mule apps exposing REST APIs must utilize APIKit Router to map HTTP listener requests automatically against RAML or OAS contracts.",
    audit_strategy: "Search for <apikit:router> elements in XML configurations, verifying that inbound listener requests pass through them."
  },
  "BP-00008": {
    rationale: "Without autodiscovery, endpoints bypass gateway governance, allowing clients to circumvent traffic policies, rate limiting, and security rules.",
    coe_standard: "Every Mule API must configure an <api-gateway:autodiscovery> element linking the implementation flow directly to Anypoint API Manager.",
    audit_strategy: "Locate <api-gateway:autodiscovery> tags in XML files and verify their binding to valid API IDs and flows."
  },
  "BP-00009": {
    rationale: "Transmitting data over plaintext HTTP allows eavesdropping and man-in-the-middle attacks on sensitive business and client information.",
    coe_standard: "All HTTP listener and outbound request connections must utilize the HTTPS protocol and reference valid TLS context configs with trusted keys.",
    audit_strategy: "Ensure the protocol attribute on connector connections is set to HTTPS and references a TLS Context definition."
  },
  "BP-00010": {
    rationale: "Processing unvalidated inputs leads to malformed payloads, buffer overflow vulnerabilities, or unexpected application state.",
    coe_standard: "Inbound payloads and headers must be audited at flow entrypoints using explicit validation filters (e.g., the Mule Validation Module).",
    audit_strategy: "Check for the presence of the validation namespace and <validation:is-not-blank> or similar checks on inputs."
  },
  "BP-00011": {
    rationale: "Untested flow logic, boundary conditions, and exception routing paths lead to undetected bugs and regression issues in production environments.",
    coe_standard: "Every application must deploy corresponding MUnit test suites under src/test/munit/ executing validation assertions on payload and status results.",
    audit_strategy: "Search for XML configurations declared under src/test/munit/ containing active <munit:test> assertions."
  },
  "BP-00012": {
    rationale: "Packing environment-specific credentials and endpoint URLs inside unified files breaks portability across deployment environments.",
    coe_standard: "Application properties must be segregated into distinct files (e.g. dev-properties.yaml, prod-properties.yaml) loaded dynamically at runtime.",
    audit_strategy: "Audit resources for environment-prefixed configuration properties files loaded via parameterized context placeholders."
  },
  "BP-00013": {
    rationale: "Standardizing transform scripts on explicit language declarations prevents syntax ambiguities, parser failures, and performance drops.",
    coe_standard: "DataWeave transform components must declare the script version header (%dw 2.0) and output MIME types explicitly.",
    audit_strategy: "Inspect <ee:set-payload> and <ee:transform> nodes to confirm transform scripts contain '%dw 2.0' and output directives."
  },
  "BP-00014": {
    rationale: "Choice Router configurations that fail to declare fallback pathways throw unhandled routing exceptions when unmatched inputs occur.",
    coe_standard: "Choice Router scopes must declare a default <otherwise> child block to catch unmapped conditions and return standard fallback payloads.",
    audit_strategy: "Verify every choice router component contains a nested <otherwise> element inside flow XML configurations."
  },
  "BP-00015": {
    rationale: "Failing to define categories on Logger components aggregates all logs inside system namespaces, causing log search friction and console spam.",
    coe_standard: "Logger elements must specify explicit, qualified 'category' attributes to allow microservice level filtering and centralized log parsing.",
    audit_strategy: "Check logger definitions in Mule flows and ensure the category attribute is set."
  }
};

const getMetadata = (id) => RULE_METADATA[id] || {
  rationale: "Following MuleSoft best practices ensures high availability, security, and maintainability.",
  coe_standard: "Adhere to the corresponding MuleSoft and enterprise integration pattern guidelines.",
  audit_strategy: "Verify flow and configuration elements against security and design guidelines."
};

function BestPracticesScreen({ report, scanId }) {
  const [selectedRuleId, setSelectedRuleId] = React.useState(null);
  const [isExportingPdf, setIsExportingPdf] = React.useState(false);
  const [exportProgress, setExportProgress] = React.useState({ step: '', count: 0, total: 0 });

  // Filter to show ONLY Achieved best practices
  const bestPractices = (report?.best_practices || []).filter(bp => bp.status === 'Achieved');

  // Set default selection
  React.useEffect(() => {
    if (bestPractices.length > 0 && !selectedRuleId) {
      setSelectedRuleId(bestPractices[0].id);
    }
  }, [bestPractices, selectedRuleId]);

  const selectedRule = bestPractices.find(bp => bp.id === selectedRuleId) || bestPractices[0];

  const exportBestPracticesPDF = async () => {
    setIsExportingPdf(true);
    setExportProgress({ step: 'Initializing PDF export...', count: 0, total: bestPractices.length });

    try {
      // Small timeout to allow progress modal to render
      await new Promise(r => setTimeout(r, 200));

      const pdf = new jsPDF('p', 'mm', 'a4');
      const pageWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();
      const margin = 15;
      const contentWidth = pageWidth - (margin * 2);

      // --- PAGE 1: TITLE & SUMMARY ---
      // Branded Header (PwC Orange banner)
      pdf.setFillColor(253, 81, 8); // PwC Orange
      pdf.rect(0, 0, pageWidth, 40, 'F');
      
      pdf.setTextColor(255, 255, 255);
      pdf.setFont('Helvetica', 'bold');
      pdf.setFontSize(22);
      pdf.text('MuleQube Compliance Report', margin, 20);
      
      pdf.setFont('Helvetica', 'normal');
      pdf.setFontSize(10);
      pdf.text('Achieved Best Practices & Integration Standards Audit', margin, 28);
      
      // Project Info Box
      pdf.setFillColor(245, 247, 250);
      pdf.rect(margin, 50, contentWidth, 35, 'F');
      
      pdf.setTextColor(50, 50, 50);
      pdf.setFont('Helvetica', 'bold');
      pdf.setFontSize(11);
      pdf.text(`Project: ${report?.project_name || 'Mule Application'}`, margin + 5, 60);
      pdf.setFont('Helvetica', 'normal');
      pdf.text(`Analysis Date: ${new Date(report?.created_at || Date.now()).toLocaleString()}`, margin + 5, 68);
      pdf.text(`Status: COMPLIANT (Achieved ${bestPractices.length} Standards)`, margin + 5, 75);

      // Standards Checklist Title
      pdf.setTextColor(253, 81, 8); // PwC Orange
      pdf.setFont('Helvetica', 'bold');
      pdf.setFontSize(14);
      pdf.text('Compliance Standards Checklist', margin, 100);
      pdf.line(margin, 102, margin + 70, 102);

      let yPos = 110;
      
      // Helper to write text line-by-line with auto page breaks
      const writeTextLines = (lines, x, startY, fontColor, fontSize, fontType = 'normal', lineHeight = 5, pageLimit = 270) => {
        let y = startY;
        pdf.setTextColor(...fontColor);
        pdf.setFontSize(fontSize);
        pdf.setFont('Helvetica', fontType);
        for (let idx = 0; idx < lines.length; idx++) {
          if (y > pageLimit) {
            pdf.addPage();
            pdf.setFillColor(253, 81, 8); // PwC Orange
            pdf.rect(0, 0, pageWidth, 20, 'F');
            pdf.setTextColor(255, 255, 255);
            pdf.setFont('Helvetica', 'bold');
            pdf.setFontSize(10);
            pdf.text('MuleQube Best Practices Compliance Report (Continued)', margin, 13);
            
            // Restore text styling
            pdf.setTextColor(...fontColor);
            pdf.setFontSize(fontSize);
            pdf.setFont('Helvetica', fontType);
            y = 35;
          }
          pdf.text(lines[idx], x, y);
          y += lineHeight;
        }
        return y;
      };

      // Helper to print monospaced code line-by-line with wrapping and pagination
      const writeCodeLines = (code, startY) => {
        let y = startY;
        pdf.setFont('Courier', 'normal');
        pdf.setFontSize(7.5);
        pdf.setTextColor(60, 60, 60);

        const rawLines = code.split('\n');
        for (let i = 0; i < rawLines.length; i++) {
          const rawLine = rawLines[i];
          // Wrap code line to fit content width nicely
          const wrappedLines = pdf.splitTextToSize(rawLine, contentWidth - 10);
          
          for (let j = 0; j < wrappedLines.length; j++) {
            if (y > 270) {
              pdf.addPage();
              
              // Header Banner on new page
              pdf.setFillColor(253, 81, 8);
              pdf.rect(0, 0, pageWidth, 20, 'F');
              pdf.setTextColor(255, 255, 255);
              pdf.setFont('Helvetica', 'bold');
              pdf.setFontSize(10);
              pdf.text('MuleQube Best Practices Compliance Report (Continued)', margin, 13);
              
              // Restore code font
              pdf.setFont('Courier', 'normal');
              pdf.setFontSize(7.5);
              pdf.setTextColor(60, 60, 60);
              y = 35;
            }
            pdf.text(wrappedLines[j], margin + 5, y);
            y += 4;
          }
        }
        return y;
      };

      // Summary table of achieved rules on page 1
      bestPractices.forEach((bp) => {
        pdf.setTextColor(46, 125, 50); // Green for Achieved
        pdf.setFont('Helvetica', 'bold');
        pdf.setFontSize(10);
        pdf.text('[VERIFIED]', margin, yPos);

        pdf.setTextColor(0, 0, 0);
        pdf.setFont('Helvetica', 'bold');
        pdf.text(`${bp.id}: ${bp.name}`, margin + 22, yPos);

        pdf.setTextColor(120, 120, 120);
        pdf.setFont('Helvetica', 'normal');
        pdf.setFontSize(8);
        pdf.text(`Severity: ${bp.severity || 'Medium'}`, pageWidth - margin - 30, yPos);

        yPos += 7;
      });

      // --- PAGE 2+: DETAILED AUDIT FOR EACH BEST PRACTICE ---
      for (let index = 0; index < bestPractices.length; index++) {
        const bp = bestPractices[index];
        setExportProgress({ step: `Exporting details for ${bp.id}...`, count: index + 1, total: bestPractices.length });
        
        pdf.addPage();
        
        // Draw page header banner
        pdf.setFillColor(253, 81, 8); // PwC Orange
        pdf.rect(0, 0, pageWidth, 20, 'F');
        pdf.setTextColor(255, 255, 255);
        pdf.setFont('Helvetica', 'bold');
        pdf.setFontSize(10);
        pdf.text('MuleQube Best Practices Compliance Report', margin, 13);

        let y = 35;

        // Rule Title
        pdf.setFillColor(46, 125, 50); // Green bar
        pdf.rect(margin, y - 4, 3, 10, 'F');
        
        pdf.setTextColor(0, 0, 0);
        pdf.setFont('Helvetica', 'bold');
        pdf.setFontSize(12);
        pdf.text(`${bp.id}: ${bp.name}`, margin + 6, y);
        y += 6;

        pdf.setTextColor(100, 100, 100);
        pdf.setFont('Helvetica', 'bold');
        pdf.setFontSize(8.5);
        pdf.text(`STATUS: VERIFIED COMPLIANT  |  SEVERITY: ${String(bp.severity || 'Medium').toUpperCase()}`, margin + 6, y);
        y += 8;

        // Rule Description
        pdf.setTextColor(50, 50, 50);
        pdf.setFont('Helvetica', 'bold');
        pdf.setFontSize(9.5);
        pdf.text('Rule Description:', margin, y);
        y += 5;

        const splitDesc = pdf.splitTextToSize(bp.description || 'No description provided.', contentWidth);
        y = writeTextLines(splitDesc, margin, y, [80, 80, 80], 9, 'normal', 4.5, 270);
        y += 4;

        // Rule Verification standard
        pdf.setTextColor(50, 50, 50);
        pdf.setFont('Helvetica', 'bold');
        pdf.setFontSize(9.5);
        pdf.text('Verification Standard Details:', margin, y);
        y += 5;

        const splitDetails = pdf.splitTextToSize(bp.details || 'No verification details available.', contentWidth);
        y = writeTextLines(splitDetails, margin, y, [80, 80, 80], 9, 'normal', 4.5, 270);
        y += 6;

        // Guidelines & Standards
        const meta = getMetadata(bp.id);
        
        pdf.setTextColor(253, 81, 8); // PwC Orange
        pdf.setFont('Helvetica', 'bold');
        pdf.setFontSize(9.5);
        pdf.text('Threat Model Rationale:', margin, y);
        y += 5;

        const splitRat = pdf.splitTextToSize(meta.rationale, contentWidth);
        y = writeTextLines(splitRat, margin, y, [80, 80, 80], 9, 'normal', 4.5, 270);
        y += 4;

        pdf.setTextColor(253, 81, 8); // PwC Orange
        pdf.setFont('Helvetica', 'bold');
        pdf.setFontSize(9.5);
        pdf.text('Center of Excellence (CoE) Standard:', margin, y);
        y += 5;

        const splitCoe = pdf.splitTextToSize(meta.coe_standard, contentWidth);
        y = writeTextLines(splitCoe, margin, y, [80, 80, 80], 9, 'normal', 4.5, 270);
        y += 4;

        pdf.setTextColor(253, 81, 8); // PwC Orange
        pdf.setFont('Helvetica', 'bold');
        pdf.setFontSize(9.5);
        pdf.text('Audit Strategy:', margin, y);
        y += 5;

        const splitAudit = pdf.splitTextToSize(meta.audit_strategy, contentWidth);
        y = writeTextLines(splitAudit, margin, y, [80, 80, 80], 9, 'normal', 4.5, 270);
        y += 8;

        // Code Proofs
        pdf.setTextColor(0, 0, 0);
        pdf.setFont('Helvetica', 'bold');
        pdf.setFontSize(10.5);
        pdf.text(`Verified Code Proofs (${bp.achieved_snippets?.length || 0})`, margin, y);
        pdf.line(margin, y + 1.5, margin + 40, y + 1.5);
        y += 8;

        if (bp.achieved_snippets && bp.achieved_snippets.length > 0) {
          for (let sIdx = 0; sIdx < bp.achieved_snippets.length; sIdx++) {
            const snippet = bp.achieved_snippets[sIdx];
            
            if (y > 255) {
              pdf.addPage();
              pdf.setFillColor(253, 81, 8);
              pdf.rect(0, 0, pageWidth, 20, 'F');
              pdf.setTextColor(255, 255, 255);
              pdf.setFont('Helvetica', 'bold');
              pdf.setFontSize(10);
              pdf.text('MuleQube Best Practices Compliance Report (Continued)', margin, 13);
              y = 35;
            }

            pdf.setTextColor(46, 125, 50);
            pdf.setFont('Helvetica', 'bold');
            pdf.setFontSize(8.5);
            pdf.text(`Snippet #${sIdx + 1} - File: ${snippet.file_path}`, margin, y);
            y += 5;

            y = writeCodeLines(snippet.code, y);
            y += 6;
          }
        } else {
          pdf.setTextColor(120, 120, 120);
          pdf.setFont('Helvetica', 'oblique');
          pdf.setFontSize(9);
          pdf.text('This best practice is verified, but has no specific file configurations to display.', margin, y);
          y += 6;
        }

        pdf.setDrawColor(220, 220, 220);
        pdf.line(margin, y - 2, pageWidth - margin, y - 2);
      }

      pdf.save(`MuleQube_BestPractices_Audit_${(report?.project_name || 'Audit').replace(/[^a-z0-9]/gi, '_')}.pdf`);
    } catch (err) {
      console.error('PDF Best Practices Export Error:', err);
      alert('PDF generation failed. Check details in the developer console.');
    } finally {
      setIsExportingPdf(false);
      setExportProgress({ step: '', count: 0, total: 0 });
    }
  };

  return (
    <div className="flex flex-col lg:flex-row h-full w-full animate-[fadeIn_0.5s_ease-out]">
      {/* PDF Export Progress Overlay */}
      {isExportingPdf && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-2xl p-10 flex flex-col items-center gap-6 w-full max-w-md mx-4">
            <div className="w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center">
              <span className="material-symbols-outlined text-primary text-3xl animate-spin">autorenew</span>
            </div>
            <div className="text-center">
              <h3 className="text-lg font-extrabold text-on-surface mb-1">Generating Compliance PDF</h3>
              <p className="text-sm text-on-surface-variant font-medium">{exportProgress.step || 'Initializing...'}</p>
            </div>
            <div className="w-full">
              <div className="flex justify-between text-xs font-bold text-on-surface-variant mb-2">
                <span>Best Practice Export</span>
                <span>{exportProgress.total > 0 ? `${exportProgress.count}/${exportProgress.total} rules` : 'Running...'}</span>
              </div>
              <div className="w-full h-2 bg-surface-variant rounded-full overflow-hidden">
                <div
                  className="h-full bg-primary rounded-full transition-all duration-500"
                  style={{ width: exportProgress.total > 0 ? `${Math.round((exportProgress.count / exportProgress.total) * 100)}%` : '60%' }}
                />
              </div>
            </div>
            <p className="text-[10px] text-on-surface-variant opacity-60 uppercase tracking-widest">Compiling layouts and wrapping code snippets securely</p>
          </div>
        </div>
      )}

      {/* Sidebar: Best Practices List */}
      <section className="bg-surface-container-low p-4 flex-shrink-0 w-full lg:w-80 lg:border-r border-surface-variant h-auto lg:h-full">
        <div className="bg-surface-container-lowest rounded-xl p-4 transition-all w-full max-h-64 lg:max-h-full overflow-y-auto h-full shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-primary">verified</span>
              <h3 className="font-headline font-bold text-lg">Checklist</h3>
            </div>
            <span className="text-xs font-label text-on-surface-variant font-medium bg-green-50 text-green-700 px-2 py-1 rounded">
              {bestPractices.length} achieved
            </span>
          </div>
          <div className="space-y-1">
            {bestPractices.map((bp) => {
              const isSelected = selectedRuleId === bp.id;
              return (
                <div 
                  key={bp.id} 
                  onClick={() => setSelectedRuleId(bp.id)} 
                  className={`flex items-start py-2.5 px-3 group cursor-pointer relative rounded-lg border-l-4 transition-all ${isSelected ? 'bg-primary/5 border-primary' : 'border-transparent hover:bg-surface-container-low'}`}
                >
                  <span className={`material-symbols-outlined text-sm mr-2 mt-0.5 ${isSelected ? 'text-primary' : 'text-green-600'}`} style={{ fontVariationSettings: "'FILL' 1" }}>
                    check_circle
                  </span>
                  <div className="flex-1 min-w-0">
                    <div className={`text-sm leading-snug truncate ${isSelected ? 'font-bold text-primary' : 'font-medium text-on-surface-variant group-hover:text-primary transition-colors'}`} title={bp.name}>
                      {bp.name}
                    </div>
                    <span className="text-[9px] font-mono text-slate-400 font-bold block mt-0.5">{bp.id}</span>
                  </div>
                </div>
              );
            })}
            {bestPractices.length === 0 && (
              <div className="text-sm font-medium text-on-surface-variant p-4 text-center">No achieved best practices found.</div>
            )}
          </div>
        </div>
      </section>

      {/* Right Content Panel */}
      <section className="flex-1 overflow-hidden flex flex-col bg-surface-container-lowest relative">
        {/* Toolbar */}
        <div className="bg-surface-container-low flex flex-wrap items-center px-6 py-2 min-h-12 border-b border-surface-variant flex-shrink-0 gap-2">
          {selectedRule && (
            <div className="flex items-center gap-2 bg-surface-container-lowest px-4 py-1.5 h-full border-b-2 border-primary">
              <span className="material-symbols-outlined text-primary text-sm">verified</span>
              <span className="text-xs font-mono text-on-surface font-bold truncate max-w-[300px]">
                {selectedRule.name}
              </span>
            </div>
          )}
          
          {selectedRule && (
            <div className="flex items-center gap-2 ml-4">
              <span className="text-[10px] font-bold text-green-700 bg-green-50 border border-green-100/60 px-2 py-0.5 rounded font-mono">
                {selectedRule.id}
              </span>
              <span className="text-[10px] font-bold text-slate-700 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded font-mono uppercase">
                Severity: {selectedRule.severity || 'Medium'}
              </span>
            </div>
          )}

          <div className="ml-auto flex items-center gap-4 text-xs font-bold text-slate-500 font-manrope bg-slate-100 px-3 py-1 rounded-full">
            Report downloadable on Dashboard
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-auto code-scrollbar relative flex flex-col bg-surface-container-lowest">
          {!selectedRule ? (
            <div className="w-full flex-1 flex flex-col items-center justify-center gap-4 text-on-surface-variant py-20 pb-[100px]">
              <span className="material-symbols-outlined text-6xl opacity-20">verified</span>
              <div className="font-mono text-sm text-center font-bold">No best practices achieved or selected.</div>
            </div>
          ) : (
            <div className="w-full flex flex-col px-8 py-6 gap-6 relative max-w-4xl mx-auto pb-24">
              {/* Description Card */}
              <div className="bg-white border border-outline-variant/60 rounded-3xl p-6 shadow-sm">
                <h3 className="text-lg font-extrabold text-slate-800 mb-2 font-manrope">Rule Description</h3>
                <p className="text-sm text-slate-600 font-semibold leading-relaxed font-manrope mb-4">
                  {selectedRule.description}
                </p>
                <div className="text-xs font-bold text-slate-800 bg-slate-50 border border-slate-100 rounded-xl p-3 leading-relaxed">
                  <span className="text-primary font-black uppercase text-[10px] tracking-wider block mb-1">Verification Standard:</span>
                  {selectedRule.details}
                </div>
              </div>

              {/* Guidelines & Standards Card */}
              <div className="bg-white border border-outline-variant/60 rounded-3xl p-6 shadow-sm space-y-4">
                <h3 className="text-lg font-extrabold text-slate-800 mb-3 font-manrope">Guidelines & Standards Review</h3>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="bg-primary/5 border border-primary/10 rounded-2xl p-4 flex flex-col justify-between">
                    <div>
                      <div className="flex items-center gap-2 mb-2">
                        <span className="material-symbols-outlined text-primary text-base">gavel</span>
                        <span className="text-[10px] font-black text-primary uppercase tracking-widest">Threat Model Rationale</span>
                      </div>
                      <p className="text-xs text-slate-600 font-semibold leading-relaxed">
                        {getMetadata(selectedRule.id).rationale}
                      </p>
                    </div>
                  </div>
                  
                  <div className="bg-[#FFF8F0] border border-orange-200/50 rounded-2xl p-4 flex flex-col justify-between">
                    <div>
                      <div className="flex items-center gap-2 mb-2">
                        <span className="material-symbols-outlined text-orange-700 text-base">shield</span>
                        <span className="text-[10px] font-black text-orange-700 uppercase tracking-widest">CoE Standard</span>
                      </div>
                      <p className="text-xs text-slate-600 font-semibold leading-relaxed">
                        {getMetadata(selectedRule.id).coe_standard}
                      </p>
                    </div>
                  </div>

                  <div className="bg-slate-50 border border-slate-200/50 rounded-2xl p-4 flex flex-col justify-between">
                    <div>
                      <div className="flex items-center gap-2 mb-2">
                        <span className="material-symbols-outlined text-slate-700 text-base">pageview</span>
                        <span className="text-[10px] font-black text-slate-700 uppercase tracking-widest">Audit Strategy</span>
                      </div>
                      <p className="text-xs text-slate-600 font-semibold leading-relaxed">
                        {getMetadata(selectedRule.id).audit_strategy}
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Verified Code Proofs Section */}
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-lg font-extrabold text-slate-800 font-manrope">Verified Compliance Files</h3>
                  <span className="text-xs font-bold text-on-surface-variant opacity-75">
                    {selectedRule.achieved_snippets?.length || 0} file(s) verified
                  </span>
                </div>
                
                {selectedRule.achieved_snippets && selectedRule.achieved_snippets.length > 0 ? (
                  <div className="divide-y divide-slate-100 border border-slate-200/80 rounded-2xl overflow-hidden shadow-sm bg-white">
                    {selectedRule.achieved_snippets.map((snippet, idx) => (
                      <div key={idx} className="flex items-center gap-3 px-4 py-3 bg-white hover:bg-slate-50 transition-colors">
                        <span className="material-symbols-outlined text-green-600 text-base" style={{ fontVariationSettings: "'FILL' 1" }}>check_circle</span>
                        <span className="text-xs font-mono font-bold text-slate-600 truncate" title={snippet.file_path}>
                          {snippet.file_path}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="bg-white border border-outline-variant/60 rounded-3xl p-10 text-center flex flex-col items-center justify-center">
                    <span className="material-symbols-outlined text-4xl text-slate-300 mb-2">info</span>
                    <p className="text-xs font-medium text-slate-500 italic max-w-sm">
                      This best practice is verified, but has no specific file configurations to display.
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

function ReportsScreen({ report }) {
  return (
    <div className="max-w-6xl mx-auto space-y-8 animate-[fadeIn_0.5s_ease-out]">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-end pb-4 gap-4">
        <div className="space-y-1">
          <nav className="flex items-center space-x-2 text-xs text-on-surface-variant mb-2">
            <span>Projects</span>
            <span className="material-symbols-outlined text-[14px]">chevron_right</span>
            <span>{report.project_name || 'mule-order-api'}</span>
            <span className="material-symbols-outlined text-[14px]">chevron_right</span>
            <span className="text-primary font-medium">Analysis Report</span>
          </nav>
          <h1 className="text-4xl font-extrabold tracking-tight text-on-surface">Analysis Report: {report.project_name || 'mule-order-api'}</h1>
        </div>
        <div className="flex gap-3">
          <button className="flex items-center gap-2 px-5 py-2.5 bg-surface-container-lowest text-primary font-semibold rounded-lg shadow-sm hover:bg-surface-container transition-all text-sm">
            <span className="material-symbols-outlined text-[20px]">download</span> JSON
          </button>
          <button className="flex items-center gap-2 px-5 py-2.5 bg-surface-container-lowest text-primary font-semibold rounded-lg shadow-sm hover:bg-surface-container transition-all text-sm">
            <span className="material-symbols-outlined text-[20px]">description</span> Markdown
          </button>
        </div>
      </div>

      <div className="grid grid-cols-12 gap-6">
        <section className="col-span-12 lg:col-span-8 bg-surface-container-lowest p-8 rounded-xl shadow-[0px_12px_32px_rgba(23,28,34,0.04)]">
          <div className="flex items-center gap-3 mb-6">
            <div className="w-1.5 h-8 bg-primary rounded-full"></div>
            <h2 className="text-xl font-bold tracking-tight">Executive Summary</h2>
          </div>
          {(() => {
            const issues = report?.issues || [];
            const highCount = report?.issues_count?.high || issues.filter(i => i.severity === 'High' || i.severity === 'Critical').length;
            const medCount = report?.issues_count?.medium || issues.filter(i => i.severity === 'Medium').length;
            const lowCount = report?.issues_count?.low || issues.filter(i => i.severity === 'Low').length;
            const grade = (report?.grade === 'F' || highCount > 0) ? 'F' : 'P';
            const isFail = grade === 'F';
            // Get top categories by issue count
            const catCounts = {};
            issues.forEach(i => { catCounts[i.category] = (catCounts[i.category] || 0) + 1; });
            const topCats = Object.entries(catCounts).sort((a,b) => b[1]-a[1]).slice(0, 3);
            // Top 2 high severity issues for action items
            const highIssues = issues.filter(i => i.severity === 'High' || i.severity === 'Critical').slice(0, 2);
            const avgHealth = report?.metrics ? Math.round(
              Object.values(report.metrics).reduce((a,v) => a+v, 0) / Object.keys(report.metrics).length
            ) : 0;
            return (
              <div className="prose prose-slate max-w-none text-on-surface-variant leading-relaxed space-y-4">
                <p>
                  The automated scan of{' '}
                  <code className="bg-surface-container-high px-1.5 py-0.5 rounded text-primary font-mono text-sm">{report.project_name || 'Mule Application'}</code>{' '}
                  has completed. The overall quality grade is{' '}
                  <span className={`font-extrabold text-lg ${isFail ? 'text-error' : 'text-primary'}`}>{grade}</span>{' '}
                  with an average health score of{' '}
                  <span className={`font-bold ${avgHealth >= 90 ? 'text-primary' : avgHealth >= 70 ? 'text-tertiary' : 'text-error'}`}>{avgHealth}%</span>.
                  A total of <strong>{issues.length} issues</strong> were detected:{' '}
                  <span className="text-error font-bold">{highCount} high/critical</span>,{' '}
                  <span className="text-tertiary font-bold">{medCount} medium</span>, and{' '}
                  <span className="text-primary font-bold">{lowCount} low severity</span>.
                </p>
                {topCats.length > 0 && (
                  <p>
                    The most affected areas are{' '}
                    {topCats.map(([cat, count], i) => (
                      <span key={cat}>
                        <code className="bg-surface-container-high px-1.5 py-0.5 rounded text-primary font-mono text-xs">{cat}</code>
                        {` (${count} issues)`}{i < topCats.length - 1 ? ', ' : ''}
                      </span>
                    ))}.
                    {isFail
                      ? ' Immediate remediation is required before production deployment.'
                      : ' The application meets the quality gate but continuous improvement is recommended.'}
                  </p>
                )}
                {highIssues.length > 0 && (
                  <div className="mt-2">
                    <p className="text-xs font-black text-error uppercase tracking-wider mb-2">Immediate Action Required</p>
                    <ul className="space-y-1">
                      {highIssues.map((issue, i) => (
                        <li key={i} className="text-sm flex gap-2">
                          <span className="text-error mt-0.5">▸</span>
                          <span><strong>{issue.category}:</strong> {issue.description}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            );
          })()}
          
          <div className="grid grid-cols-3 gap-4 mt-8">
            <div className="bg-surface-container-low p-4 rounded-lg">
              <p className="text-xs font-bold text-on-surface-variant uppercase tracking-wider mb-1">Critical Risks</p>
              <p className={`text-2xl font-extrabold ${(report?.issues_count?.high || 0) > 0 ? 'text-error' : 'text-primary'}`}>
                {report?.issues_count?.high || 0}
              </p>
            </div>
            <div className="bg-surface-container-low p-4 rounded-lg">
              <p className="text-xs font-bold text-on-surface-variant uppercase tracking-wider mb-1">Code Quality</p>
              {(() => {
                const isFail = report?.grade === 'F' || (report?.issues_count?.high > 0);
                return (
                  <p className={`text-2xl font-extrabold ${isFail ? 'text-error' : 'text-primary'}`}>
                    {isFail ? 'F' : 'P'}
                  </p>
                );
              })()}
            </div>
            <div className="bg-surface-container-low p-4 rounded-lg">
              <p className="text-xs font-bold text-on-surface-variant uppercase tracking-wider mb-1">Maintainability</p>
              <p className="text-2xl font-extrabold text-primary">{report?.metrics?.maintainability || 0}%</p>
            </div>
          </div>
        </section>

        <div className="col-span-12 lg:col-span-4 relative overflow-hidden bg-primary-container rounded-xl p-8 text-white flex flex-col justify-between">
          <img className="absolute inset-0 w-full h-full object-cover mix-blend-overlay opacity-30" alt="abstract data visualization" src="https://lh3.googleusercontent.com/aida-public/AB6AXuBLrWwvGvDLkH3UaOJYFKJOvzcaCqiJ71KEUXXUndZlx7JGaswhMwHwYJJCLqh9G0epfzGEfUHzRHnbOkIGx6F0nOVBigzR1E53jfQKnP1WnGHX7vdtEU8g_4AOtzUlvJLs9RjFmr2CURZDaskmuOudQfdDB9qemNZccemOZpPQ2FUityhDunchjdhHED5L6_7JRwV8iFQGpVwwAZ-WjMgnZRWUlW1NJdi3ffrhCNup3raMcv4GCwZqXctvHSWsVuqjM02VhI7VKBY"/>
          <div className="relative z-10">
            <h3 className="text-lg font-bold mb-2">Health Distribution</h3>
            <p className="text-sm text-on-primary-container leading-snug">Performance remains stable while security debt shows a slight upward trend this sprint.</p>
          </div>
          <div className="relative z-10 mt-8">
            <div className="flex justify-between items-end mb-2">
              <span className="text-3xl font-black">94.2</span>
              <span className="text-xs font-bold bg-white/20 px-2 py-0.5 rounded-full">UP 2.4%</span>
            </div>
            <div className="w-full h-2 bg-white/20 rounded-full overflow-hidden">
              <div className="w-3/4 h-full bg-white rounded-full"></div>
            </div>
          </div>
        </div>

        <section className="col-span-12 bg-surface-container-low p-8 rounded-xl">
          <div className="flex items-center justify-between mb-8">
            <div className="flex items-center gap-3">
              <span className="material-symbols-outlined text-primary text-3xl">psychology</span>
              <h2 className="text-xl font-bold tracking-tight">AI-Generated Recommendations</h2>
            </div>
            <span className="text-[10px] bg-primary text-white px-2 py-1 rounded font-bold tracking-widest uppercase">Proprietary ML Logic</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {(report?.issues || []).filter(i => i.severity === 'High' || i.type === 'AI Insight').slice(0, 4).map((issue, idx) => {
              const borderColors = ['border-error', 'border-tertiary-container', 'border-primary', 'border-outline'];
              const bgColors = ['bg-error-container', 'bg-tertiary-fixed', 'bg-primary-fixed', 'bg-secondary-container'];
              const textColors = ['text-on-error-container', 'text-on-tertiary-fixed', 'text-primary', 'text-on-secondary-container'];
              const icons = ['security', 'bolt', 'inventory_2', 'psychology'];
              
              const border = borderColors[idx % 4];
              const bg = bgColors[idx % 4];
              const text = textColors[idx % 4];
              const icon = icons[idx % 4];

              return (
                <div key={idx} className={`bg-surface-container-lowest p-6 rounded-lg group hover:shadow-md transition-all border-l-4 ${border}`}>
                  <div className="flex items-start gap-4">
                    <div className={`${bg} p-2 rounded-lg ${text}`}>
                      <span className="material-symbols-outlined" style={{ fontVariationSettings: "'FILL' 1" }}>{icon}</span>
                    </div>
                    <div className="space-y-2">
                      <h4 className="font-bold text-on-surface">{issue.type || 'Action Items'} • {issue.severity}</h4>
                      <p className="text-sm text-on-surface-variant leading-relaxed">{issue.description}</p>
                      {issue.fix_suggestion && (
                        <p className="text-xs font-mono font-medium text-primary mt-2">{issue.fix_suggestion}</p>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
            
            {(!report?.issues || report.issues.length === 0) && (
              <div className="col-span-full text-center text-on-surface-variant p-6">No recommendations available at this time.</div>
            )}
          </div>
        </section>

        <div className="col-span-12 pt-8 flex justify-center pb-8">
          <div className="w-full flex flex-col items-center gap-6 p-10 bg-surface-container-highest rounded-2xl">
            <div className="text-center space-y-2">
              <h3 className="text-xl md:text-2xl font-bold">Inconsistent results?</h3>
              <p className="text-on-surface-variant">Update your local repository and trigger a fresh analysis with the latest signatures.</p>
            </div>
            <button onClick={() => window.location.reload()} className="group flex items-center gap-3 px-10 py-4 bg-primary text-white font-bold rounded-xl shadow-lg hover:shadow-primary/30 hover:scale-[1.02] active:scale-95 transition-all">
              <span className="material-symbols-outlined group-hover:rotate-180 transition-transform duration-500">sync</span>
              Re-scan Project
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function AIMetricsScreen() {
  const [metrics, setMetrics] = React.useState([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState(null);
  const [isRefreshing, setIsRefreshing] = React.useState(false);

  // Filters State
  const [selectedModel, setSelectedModel] = React.useState('All');
  const [selectedStatus, setSelectedStatus] = React.useState('All');
  const [timeWindow, setTimeWindow] = React.useState('All');
  const [searchQuery, setSearchQuery] = React.useState('');
  const [sortBy, setSortBy] = React.useState('Newest');
  
  // Table Pagination State
  const [currentPage, setCurrentPage] = React.useState(1);
  const [rowsPerPage, setRowsPerPage] = React.useState(10);

  // Expanded Row index state (tracks absolute row index in sortedMetrics)
  const [activeRowIndex, setActiveRowIndex] = React.useState(null);

  const fetchMetrics = async (isRef = false) => {
    if (isRef) setIsRefreshing(true);
    else setLoading(true);
    try {
      const res = await axios.get(`${API_BASE_URL}/llm-usage`);
      setMetrics(res.data);
      setError(null);
    } catch (err) {
      setError("Failed to load metrics. Check if backend is active.");
    } finally {
      setLoading(false);
      setIsRefreshing(false);
    }
  };

  React.useEffect(() => {
    fetchMetrics();
  }, []);

  if (loading) return (
    <div className="flex flex-col items-center justify-center p-24 animate-pulse text-primary font-manrope font-semibold gap-3 min-h-[400px]">
      <span className="material-symbols-outlined animate-spin text-5xl">sync</span>
      <span className="text-lg">Analyzing LLM telemetry metrics...</span>
    </div>
  );

  if (error) return (
    <div className="text-error bg-error/5 border border-error/20 p-8 rounded-3xl font-manrope font-bold flex flex-col md:flex-row gap-6 items-center max-w-2xl mx-auto mt-12 shadow-sm">
      <span className="material-symbols-outlined text-5xl">error</span>
      <div className="flex-1 text-center md:text-left">
        <h4 className="text-xl text-on-surface">System Telemetry Error</h4>
        <p className="text-sm text-on-surface-variant font-medium mt-1 leading-relaxed">{error}</p>
      </div>
      <button onClick={() => fetchMetrics()} className="px-6 py-2.5 bg-error text-white text-sm font-bold rounded-xl shadow-md hover:bg-error/95 transition-colors">Retry Fetch</button>
    </div>
  );

  if (metrics.length === 0) return (
    <div className="text-center p-20 bg-surface-container-lowest border border-outline-variant/30 rounded-3xl max-w-2xl mx-auto mt-12 shadow-sm flex flex-col items-center gap-6">
      <div className="w-20 h-20 bg-primary/10 rounded-full flex items-center justify-center text-primary animate-bounce">
        <span className="material-symbols-outlined text-4xl">analytics</span>
      </div>
      <div className="space-y-2">
        <h3 className="text-xl font-bold text-on-surface">No AI Usage Records Available</h3>
        <p className="text-on-surface-variant text-sm max-w-md mx-auto leading-relaxed">
          AI execution logs are captured automatically when you request fix recommendations, generate reports, or execute chat audits. Run an AI request inside the Issues panel to populate telemetry data.
        </p>
      </div>
      <button onClick={() => fetchMetrics(true)} className="px-6 py-2.5 bg-primary text-white text-sm font-bold rounded-xl shadow-lg flex items-center gap-2 hover:opacity-95 transition-opacity">
        <span className="material-symbols-outlined text-sm">sync</span> Check Again
      </button>
    </div>
  );


  // Filter logic
  const filteredMetrics = metrics.filter(m => {
    // Model Filter
    if (selectedModel !== 'All') {
      const isClaude = m.model_name?.toLowerCase().includes('claude');
      if (selectedModel === 'Claude' && !isClaude) return false;
      if (selectedModel === 'Llama' && isClaude) return false;
    }

    // Status Filter
    if (selectedStatus !== 'All' && m.status !== selectedStatus) return false;

    // Time Window Filter
    if (timeWindow !== 'All') {
      const timestamp = new Date(m.timestamp).getTime();
      const now = Date.now();
      if (timeWindow === '24h' && now - timestamp > 24 * 60 * 60 * 1000) return false;
      if (timeWindow === '7d' && now - timestamp > 7 * 24 * 60 * 60 * 1000) return false;
      if (timeWindow === '30d' && now - timestamp > 30 * 24 * 60 * 60 * 1000) return false;
    }

    // Search query on Model, status, or error messages
    if (searchQuery.trim() !== '') {
      const query = searchQuery.toLowerCase();
      const matchesModel = m.model_name?.toLowerCase().includes(query);
      const matchesError = m.error_message?.toLowerCase().includes(query);
      const matchesStatus = m.status?.toLowerCase().includes(query);
      if (!matchesModel && !matchesError && !matchesStatus) return false;
    }

    return true;
  });

  // Sort logic
  const sortedMetrics = [...filteredMetrics].sort((a, b) => {
    if (sortBy === 'Newest') return new Date(b.timestamp) - new Date(a.timestamp);
    if (sortBy === 'Oldest') return new Date(a.timestamp) - new Date(b.timestamp);
    if (sortBy === 'MaxTokens') return (b.total_tokens_used || 0) - (a.total_tokens_used || 0);
    if (sortBy === 'MinTokens') return (a.total_tokens_used || 0) - (b.total_tokens_used || 0);
    return 0;
  });

  // Pagination bounds
  const indexOfLastRow = currentPage * rowsPerPage;
  const indexOfFirstRow = indexOfLastRow - rowsPerPage;
  const currentRows = sortedMetrics.slice(indexOfFirstRow, indexOfLastRow);
  const totalPages = Math.ceil(sortedMetrics.length / rowsPerPage) || 1;

  // KPIs (Dynamically calculated based on the current filtered subset)
  const totalCalls = filteredMetrics.length;
  const successCalls = filteredMetrics.filter(m => m.status === 'SUCCESS').length;
  const successRate = totalCalls > 0 ? ((successCalls / totalCalls) * 100).toFixed(1) : '0.0';
  
  const totalPromptTokens = filteredMetrics.reduce((acc, m) => acc + (m.prompt_tokens || 0), 0);
  const totalCompletionTokens = filteredMetrics.reduce((acc, m) => acc + (m.completion_tokens || 0), 0);
  const totalTokens = totalPromptTokens + totalCompletionTokens;

  
  const avgPromptLength = totalCalls > 0 
    ? Math.round(filteredMetrics.reduce((acc, m) => acc + (m.user_instruction_length || 0), 0) / totalCalls)
    : 0;

  // Donut split calculation
  const claudeTokens = filteredMetrics.filter(m => m.model_name?.toLowerCase().includes('claude')).reduce((acc, m) => acc + (m.total_tokens_used || 0), 0);
  const llamaTokens = filteredMetrics.filter(m => !m.model_name?.toLowerCase().includes('claude')).reduce((acc, m) => acc + (m.total_tokens_used || 0), 0);
  const claudePercentage = totalTokens > 0 ? (claudeTokens / totalTokens) * 100 : 0;
  const llamaPercentage = totalTokens > 0 ? (llamaTokens / totalTokens) * 100 : 0;

  // SVG Area sparkline mapping
  const chartData = [...filteredMetrics].slice(0, 15).reverse();
  const maxChartTokens = Math.max(...chartData.map(m => m.total_tokens_used || 0), 100);
  
  const svgWidth = 500;
  const svgHeight = 150;
  const padding = 20;
  const chartW = svgWidth - padding * 2;
  const chartH = svgHeight - padding * 2;
  
  let linePoints = "";
  let areaPoints = "";
  
  if (chartData.length > 0) {
    areaPoints = `${padding},${svgHeight - padding}`;
    chartData.forEach((d, i) => {
      const x = padding + (i / Math.max(chartData.length - 1, 1)) * chartW;
      const y = svgHeight - padding - ((d.total_tokens_used || 0) / maxChartTokens) * chartH;
      linePoints += `${i === 0 ? '' : ' '}${x},${y}`;
      areaPoints += ` ${x},${y}`;
    });
    areaPoints += ` ${padding + chartW},${svgHeight - padding}`;
  }

  const gridLines = [0, 0.25, 0.5, 0.75, 1].map((val) => {
    const y = padding + val * chartH;
    const label = Math.round(maxChartTokens - val * maxChartTokens);
    return { y, label };
  });

  const handleResetFilters = () => {
    setSelectedModel('All');
    setSelectedStatus('All');
    setTimeWindow('All');
    setSearchQuery('');
    setSortBy('Newest');
    setCurrentPage(1);
  };

  return (
    <div className="font-manrope animate-[fadeIn_0.5s_ease-out] w-full max-w-6xl mx-auto pb-24">
      
      {/* HEADER SECTION */}
      <div className="mb-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-14 h-14 rounded-2xl bg-primary/10 flex items-center justify-center text-primary shadow-sm">
            <span className="material-symbols-outlined text-3xl">analytics</span>
          </div>
          <div>
            <h1 className="text-3xl font-extrabold tracking-tight text-on-surface">AI Execution Metrics</h1>
            <p className="text-on-surface-variant text-sm font-medium">Real-time model latency, token ingestion, and costing stats.</p>
          </div>
        </div>
        
        <div className="flex gap-2">
          <button
            onClick={() => fetchMetrics(true)}
            disabled={isRefreshing}
            className="flex items-center gap-2 px-5 py-2.5 bg-white border border-surface-variant rounded-xl text-sm font-bold hover:bg-surface-container transition-all text-on-surface shadow-sm disabled:opacity-50 cursor-pointer"
          >
            <span className={`material-symbols-outlined text-lg ${isRefreshing ? 'animate-spin' : ''}`}>sync</span>
            {isRefreshing ? 'Syncing...' : 'Sync Logs'}
          </button>
        </div>
      </div>

      {/* KPI GRID CARD SECTION */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 mb-10">
        
        {/* KPI 1: Invocations */}
        <div className="bg-surface-container-lowest border border-outline-variant/30 rounded-3xl p-6 shadow-sm hover:shadow-md transition-shadow relative overflow-hidden flex flex-col justify-between h-[130px]">
          <div className="absolute right-[-10px] top-[-10px] w-20 h-20 rounded-full blur-3xl opacity-10 bg-primary"></div>
          <div className="flex justify-between items-center relative z-10">
            <span className="text-xs font-bold text-on-surface-variant uppercase tracking-wider">AI Invocations</span>
            <div className="w-9 h-9 rounded-xl bg-primary/10 flex items-center justify-center text-primary">
              <span className="material-symbols-outlined text-lg">smart_toy</span>
            </div>
          </div>
          <div className="mt-2">
            <div className="text-3xl font-black text-on-surface">{totalCalls}</div>
            <div className="text-[10px] text-on-surface-variant font-bold mt-1">
              Active Filters • {filteredMetrics.length} displayed
            </div>
          </div>
        </div>

        {/* KPI 2: Success Rate */}
        <div className="bg-surface-container-lowest border border-outline-variant/30 rounded-3xl p-6 shadow-sm hover:shadow-md transition-shadow relative overflow-hidden flex flex-col justify-between h-[130px]">
          <div className="absolute right-[-10px] top-[-10px] w-20 h-20 rounded-full blur-3xl opacity-10 bg-green-500"></div>
          <div className="flex justify-between items-center relative z-10">
            <span className="text-xs font-bold text-on-surface-variant uppercase tracking-wider">Success Rate</span>
            <div className="w-9 h-9 rounded-xl bg-[#4CAF50]/15 flex items-center justify-center text-[#4CAF50]">
              <span className="material-symbols-outlined text-lg">check_circle</span>
            </div>
          </div>
          <div className="mt-2">
            <div className="text-3xl font-black text-on-surface">{successRate}%</div>
            <div className="text-[10px] text-on-surface-variant font-bold mt-1 flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-[#4CAF50] inline-block animate-pulse"></span>
              {successCalls} successful • {totalCalls - successCalls} failed
            </div>
          </div>
        </div>

        {/* KPI 3: Token Ingestion */}
        <div className="bg-surface-container-lowest border border-outline-variant/30 rounded-3xl p-6 shadow-sm hover:shadow-md transition-shadow relative overflow-hidden flex flex-col justify-between h-[130px]">
          <div className="absolute right-[-10px] top-[-10px] w-20 h-20 rounded-full blur-3xl opacity-10 bg-amber-500"></div>
          <div className="flex justify-between items-center relative z-10">
            <span className="text-xs font-bold text-on-surface-variant uppercase tracking-wider">Tokens Vol.</span>
            <div className="w-9 h-9 rounded-xl bg-amber-500/10 flex items-center justify-center text-amber-700">
              <span className="material-symbols-outlined text-lg">database</span>
            </div>
          </div>
          <div className="mt-2">
            <div className="text-3xl font-black text-on-surface font-mono truncate">{totalTokens.toLocaleString()}</div>
            <div className="text-[10px] text-on-surface-variant font-semibold mt-1 truncate">
              {totalPromptTokens.toLocaleString()} prompt • {totalCompletionTokens.toLocaleString()} comp.
            </div>
          </div>
        </div>
      </div>

      {/* INTERACTIVE VISUAL CHARTS SECTION */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 mb-12">
        
        {/* Token Usage Sparkline Chart */}
        <div className="lg:col-span-7 bg-surface-container-lowest border border-outline-variant/30 rounded-3xl p-6 shadow-sm flex flex-col justify-between min-h-[300px]">
          <div>
            <h3 className="text-lg font-bold text-on-surface mb-1 flex items-center gap-2">
              <span className="material-symbols-outlined text-primary">show_chart</span>
              Token Consumption Trend
            </h3>
            <p className="text-xs text-on-surface-variant">Timeline showcasing total tokens consumed per request (up to 15 runs).</p>
          </div>
          
          <div className="my-6 flex justify-center w-full">
            {chartData.length === 0 ? (
              <div className="text-xs font-bold text-on-surface-variant text-center py-12">No chronologic data match the filters.</div>
            ) : (
              <div className="relative w-full h-[155px] flex items-end">
                <svg width="100%" height="150" viewBox={`0 0 ${svgWidth} ${svgHeight}`} preserveAspectRatio="none" className="w-full">
                  <defs>
                    <linearGradient id="chartGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#FF6B00" stopOpacity="0.25" />
                      <stop offset="100%" stopColor="#FF6B00" stopOpacity="0.0" />
                    </linearGradient>
                  </defs>
                  
                  {/* Grid Lines */}
                  {gridLines.map((gl, i) => (
                    <g key={i}>
                      <line x1={padding} y1={gl.y} x2={svgWidth - padding} y2={gl.y} stroke="#e0e0e0" strokeDasharray="3 3" strokeWidth="1" />
                      <text x={padding - 5} y={gl.y + 3} textAnchor="end" className="text-[8px] fill-on-surface-variant font-mono">{gl.label}</text>
                    </g>
                  ))}

                  {/* Filled Area */}
                  <polygon fill="url(#chartGrad)" points={areaPoints} />

                  {/* Line */}
                  <polyline fill="none" stroke="#FF6B00" strokeWidth="2" points={linePoints} style={{ strokeLinecap: 'round', strokeLinejoin: 'round' }} />

                  {/* Key Node Dots */}
                  {chartData.map((d, i) => {
                    const x = padding + (i / Math.max(chartData.length - 1, 1)) * chartW;
                    const y = svgHeight - padding - ((d.total_tokens_used || 0) / maxChartTokens) * chartH;
                    return (
                      <circle
                        key={i}
                        cx={x}
                        cy={y}
                        r="3.5"
                        className="fill-white stroke-primary cursor-pointer hover:r-5 transition-all duration-150"
                        strokeWidth="2"
                      >
                        <title>{`${d.total_tokens_used} tokens at ${new Date(d.timestamp).toLocaleTimeString()}`}</title>
                      </circle>
                    );
                  })}
                </svg>
              </div>
            )}
          </div>
          
          <div className="flex justify-between items-center text-[10px] text-on-surface-variant/80 uppercase font-bold border-t border-outline-variant/20 pt-4">
            <span>Oldest Invocations</span>
            <span>Newest Invocations</span>
          </div>
        </div>

        {/* Model Token Share (Donut Chart) & Breakdown */}
        <div className="lg:col-span-5 bg-surface-container-lowest border border-outline-variant/30 rounded-3xl p-6 shadow-sm flex flex-col justify-between min-h-[300px]">
          <div>
            <h3 className="text-lg font-bold text-on-surface mb-1 flex items-center gap-2">
              <span className="material-symbols-outlined text-primary">pie_chart</span>
              Provider Token Split
            </h3>
            <p className="text-xs text-on-surface-variant">Comparative share of LLM tokens consumed by provider.</p>
          </div>

          <div className="flex items-center gap-8 py-6">
            <div className="relative shrink-0 flex items-center justify-center">
              <svg width="120" height="120" viewBox="0 0 120 120" className="transform -rotate-90">
                <circle cx="60" cy="60" r="45" fill="transparent" stroke="#eee" strokeWidth="12" />
                {claudePercentage > 0 && (
                  <circle
                    cx="60"
                    cy="60"
                    r="45"
                    fill="transparent"
                    stroke="#FF6B00"
                    strokeWidth="12"
                    strokeDasharray={282.7}
                    strokeDashoffset={282.7 - (282.7 * claudePercentage) / 100}
                    className="transition-all duration-1000 ease-out"
                    transform="rotate(-90 60 60)"
                  />
                )}
                {llamaPercentage > 0 && (
                  <circle
                    cx="60"
                    cy="60"
                    r="45"
                    fill="transparent"
                    stroke="#E65100"
                    strokeWidth="12"
                    strokeDasharray={282.7}
                    strokeDashoffset={282.7 - (282.7 * llamaPercentage) / 100}
                    className="transition-all duration-1000 ease-out"
                    transform={`rotate(${-90 + (claudePercentage * 360) / 100} 60 60)`}
                  />
                )}
              </svg>
              
              <div className="absolute text-center flex flex-col justify-center">
                <span className="text-lg font-black text-on-surface">{totalTokens > 1000 ? `${(totalTokens / 1000).toFixed(1)}k` : totalTokens}</span>
                <span className="text-[8px] text-on-surface-variant uppercase font-bold tracking-widest">Total Tok</span>
              </div>
            </div>

            <div className="flex-1 space-y-4 font-manrope">
              {/* Claude stats */}
              <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between text-xs font-bold text-on-surface">
                  <div className="flex items-center gap-2">
                    <span className="w-3 h-3 rounded bg-primary" />
                    Claude Share
                  </div>
                  <span>{claudePercentage.toFixed(1)}%</span>
                </div>
                <div className="text-[10px] text-on-surface-variant font-medium pl-5">
                  {claudeTokens.toLocaleString()} total tokens consumed
                </div>
              </div>
              
              {/* Llama stats */}
              <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between text-xs font-bold text-on-surface">
                  <div className="flex items-center gap-2">
                    <span className="w-3 h-3 rounded bg-[#E65100]" />
                    Llama Share
                  </div>
                  <span>{llamaPercentage.toFixed(1)}%</span>
                </div>
                <div className="text-[10px] text-on-surface-variant font-medium pl-5">
                  {llamaTokens.toLocaleString()} total tokens consumed
                </div>
              </div>
            </div>
          </div>

          {/* Prompt vs Completion breakdown bar */}
          <div className="border-t border-outline-variant/20 pt-4">
            <div className="flex justify-between text-[10px] font-bold text-on-surface-variant uppercase mb-2">
              <span>Prompt Ingest ({totalTokens > 0 ? ((totalPromptTokens / totalTokens) * 100).toFixed(0) : 0}%)</span>
              <span>Completion Output ({totalTokens > 0 ? ((totalCompletionTokens / totalTokens) * 100).toFixed(0) : 0}%)</span>
            </div>
            <div className="w-full h-3 bg-black/5 rounded-full overflow-hidden flex">
              <div className="bg-primary/80 h-full" style={{ width: totalTokens > 0 ? `${(totalPromptTokens / totalTokens) * 100}%` : '50%' }} />
              <div className="bg-primary/45 h-full" style={{ width: totalTokens > 0 ? `${(totalCompletionTokens / totalTokens) * 100}%` : '50%' }} />
            </div>
          </div>
        </div>
      </div>

      {/* CONTROLS & FILTERS TOOLBAR */}
      <div className="bg-surface-container-lowest border border-outline-variant/30 rounded-3xl p-6 shadow-sm mb-6 flex flex-col gap-6">
        
        {/* Top Filters Row */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-2">
          
          {/* Tab Selection for Model */}
          <div className="flex items-center bg-surface-container-low border border-outline-variant/30 rounded-2xl p-1 gap-1 self-start shrink-0">
            {['All', 'Claude', 'Llama'].map((provider) => {
              const count = provider === 'All' 
                ? metrics.length
                : provider === 'Claude' 
                  ? metrics.filter(m => m.model_name?.toLowerCase().includes('claude')).length
                  : metrics.filter(m => !m.model_name?.toLowerCase().includes('claude')).length;
                  
              return (
                <button
                  key={provider}
                  onClick={() => { setSelectedModel(provider); setCurrentPage(1); }}
                  className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${selectedModel === provider ? 'bg-primary text-white shadow-sm' : 'text-on-surface-variant hover:text-primary'}`}
                >
                  {provider}
                  <span className={`text-[10px] px-1.5 py-0.5 rounded-md font-mono ${selectedModel === provider ? 'bg-white/20 text-white' : 'bg-surface-container-high text-on-surface-variant'}`}>{count}</span>
                </button>
              );
            })}
          </div>

          {/* Search bar */}
          <div className="relative flex-1 max-w-md w-full">
            <span className="absolute left-4 top-1/2 -translate-y-1/2 material-symbols-outlined text-on-surface-variant/70 text-lg">search</span>
            <input
              type="text"
              placeholder="Search status, model name, or errors..."
              value={searchQuery}
              onChange={(e) => { setSearchQuery(e.target.value); setCurrentPage(1); }}
              className="w-full pl-11 pr-10 py-3 rounded-2xl border border-outline-variant/40 bg-surface-container-low text-on-surface text-sm focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-all font-manrope font-medium"
            />
            {searchQuery && (
              <button 
                onClick={() => { setSearchQuery(''); setCurrentPage(1); }}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-on-surface-variant hover:text-on-surface flex items-center justify-center p-1 rounded-full hover:bg-surface-variant cursor-pointer"
              >
                <span className="material-symbols-outlined text-sm">close</span>
              </button>
            )}
          </div>
        </div>

        {/* Dropdowns Filters Row */}
        <div className="flex flex-wrap items-center justify-between gap-4 pt-4 border-t border-outline-variant/20">
          
          <div className="flex flex-wrap items-center gap-4">
            
            {/* Status Selector */}
            <div className="flex flex-col gap-1.5">
              <span className="text-[10px] font-black uppercase text-on-surface-variant/60 tracking-wider">Filter Status</span>
              <select
                value={selectedStatus}
                onChange={(e) => { setSelectedStatus(e.target.value); setCurrentPage(1); }}
                className="pl-3 pr-8 py-2 border border-outline-variant/40 bg-white text-on-surface text-xs font-bold rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/20 appearance-none cursor-pointer relative"
              >
                <option value="All">All Statuses ({metrics.length})</option>
                <option value="SUCCESS">SUCCESS ({metrics.filter(m => m.status === 'SUCCESS').length})</option>
                <option value="FAILED">FAILED ({metrics.filter(m => m.status === 'FAILED').length})</option>
              </select>
            </div>

            {/* Time Window Selector */}
            <div className="flex flex-col gap-1.5">
              <span className="text-[10px] font-black uppercase text-on-surface-variant/60 tracking-wider">Time Window</span>
              <select
                value={timeWindow}
                onChange={(e) => { setTimeWindow(e.target.value); setCurrentPage(1); }}
                className="pl-3 pr-8 py-2 border border-outline-variant/40 bg-white text-on-surface text-xs font-bold rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/20 appearance-none cursor-pointer"
              >
                <option value="All">All Time</option>
                <option value="24h">Last 24 Hours</option>
                <option value="7d">Last 7 Days</option>
                <option value="30d">Last 30 Days</option>
              </select>
            </div>

            {/* Sort Selector */}
            <div className="flex flex-col gap-1.5">
              <span className="text-[10px] font-black uppercase text-on-surface-variant/60 tracking-wider">Sort Telemetry</span>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                className="pl-3 pr-8 py-2 border border-outline-variant/40 bg-white text-on-surface text-xs font-bold rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/20 appearance-none cursor-pointer"
              >
                <option value="Newest">Newest First</option>
                <option value="Oldest">Oldest First</option>
                <option value="MaxTokens">Highest Tokens</option>
                <option value="MinTokens">Lowest Tokens</option>
              </select>
            </div>
          </div>

          {/* Reset Filters Option */}
          {(selectedModel !== 'All' || selectedStatus !== 'All' || timeWindow !== 'All' || searchQuery !== '' || sortBy !== 'Newest') && (
            <button
              onClick={handleResetFilters}
              className="flex items-center gap-1.5 text-xs text-error hover:text-error/80 hover:underline font-bold transition-all mt-auto cursor-pointer"
            >
              <span className="material-symbols-outlined text-sm">filter_alt_off</span>
              Clear All Filters
            </button>
          )}
        </div>
      </div>

      {/* DATA GRID LOGS TABLE */}
      <div className="bg-surface-container-lowest border border-outline-variant/30 rounded-3xl overflow-hidden shadow-sm">
        
        {/* Table Title / Counter */}
        <div className="px-6 py-4 bg-surface-container-low/40 border-b border-outline-variant/30 flex justify-between items-center">
          <span className="text-sm font-bold text-on-surface">Execution Log Telemetry</span>
          <span className="text-[10px] font-mono text-on-surface-variant uppercase tracking-widest font-black">
            Displaying {indexOfFirstRow + 1} - {Math.min(indexOfLastRow, sortedMetrics.length)} of {sortedMetrics.length} records
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm whitespace-nowrap">
            <thead className="bg-surface-container-low/60 text-on-surface font-bold text-xs uppercase tracking-wider">
              <tr>
                <th className="px-6 py-4">Timestamp</th>
                <th className="px-6 py-4">Model & Provider</th>
                <th className="px-6 py-4">Execution Status</th>
                <th className="px-6 py-4 text-right">Tokens Used</th>
                <th className="px-6 py-4 text-right">Input / Output</th>
                <th className="px-6 py-4 text-center">Inspect</th>
              </tr>
            </thead>
            
            <tbody className="divide-y divide-outline-variant/30">
              {currentRows.map((row, i) => {
                const absoluteIndex = indexOfFirstRow + i;
                const isExpanded = activeRowIndex === absoluteIndex;
                const isClaude = row.model_name?.toLowerCase().includes('claude');
                
                return (
                  <React.Fragment key={absoluteIndex}>
                    {/* Primary Row */}
                    <tr 
                      onClick={() => setActiveRowIndex(isExpanded ? null : absoluteIndex)} 
                      className={`hover:bg-surface-container-low/40 transition-colors cursor-pointer ${isExpanded ? 'bg-primary/[0.02]' : ''}`}
                    >
                      <td className="px-6 py-4 text-on-surface-variant font-medium text-xs">
                        {new Date(row.timestamp).toLocaleString()}
                      </td>
                      <td className="px-6 py-4 font-bold text-on-surface flex items-center gap-2">
                        <span className={`w-2 h-2 rounded-full ${isClaude ? 'bg-primary' : 'bg-tertiary'}`} />
                        <div className="flex flex-col">
                          <span className="text-sm font-bold text-on-surface leading-tight">{row.model_name?.replace('llama-3.3-70b-versatile', 'Llama 70B').replace('claude-haiku-4-5-20251001', 'Claude Haiku')}</span>
                          <span className="text-[9px] uppercase tracking-wider text-on-surface-variant opacity-60 leading-none">{isClaude ? 'Anthropic' : 'Groq Provider'}</span>
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${row.status === 'SUCCESS' ? 'bg-[#4CAF50]/10 text-[#4CAF50]' : 'bg-error/10 text-error'}`}>
                          <span className={`w-1.5 h-1.5 rounded-full ${row.status === 'SUCCESS' ? 'bg-[#4CAF50]' : 'bg-error animate-pulse'}`} />
                          {row.status}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-right font-mono font-bold text-primary">
                        {row.total_tokens_used?.toLocaleString() || 0}
                      </td>
                      <td className="px-6 py-4 text-right font-mono text-xs text-on-surface-variant shrink-0">
                        {row.prompt_tokens?.toLocaleString()} in / {row.completion_tokens?.toLocaleString()} out
                      </td>
                      <td className="px-6 py-4 text-center">
                        <span className="material-symbols-outlined text-on-surface-variant opacity-60 transition-transform duration-200 inline-block" style={{ transform: isExpanded ? 'rotate(180deg)' : 'none' }}>
                          expand_more
                        </span>
                      </td>
                    </tr>

                    {/* Expandable Accordion Row Details */}
                    {isExpanded && (
                      <tr>
                        <td colSpan="6" className="px-6 py-6 bg-surface-container-low/30 border-y border-outline-variant/20 animate-[fadeIn_0.2s_ease-out]">
                          <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
                            
                            {/* Left detailed panel */}
                            <div className="md:col-span-4 space-y-4">
                              <h5 className="text-xs font-bold uppercase tracking-widest text-on-surface-variant/80 border-b border-outline-variant/30 pb-2">Execution Metrics</h5>
                              
                              <div className="grid grid-cols-2 gap-4">
                                <div className="bg-white/60 p-3 rounded-2xl border border-outline-variant/20 shadow-sm">
                                  <div className="text-[10px] font-bold text-on-surface-variant uppercase">Prompt Character Count</div>
                                  <div className="text-lg font-black text-on-surface font-mono mt-1">{row.user_instruction_length || 0} <span className="text-[10px] text-on-surface-variant font-bold">chars</span></div>
                                </div>
                                <div className="bg-white/60 p-3 rounded-2xl border border-outline-variant/20 shadow-sm">
                                  <div className="text-[10px] font-bold text-on-surface-variant uppercase">Avg Token Payload</div>
                                  <div className="text-lg font-black text-on-surface font-mono mt-1">{(row.total_tokens_used || 0).toLocaleString()} <span className="text-[10px] text-on-surface-variant font-bold">tok</span></div>
                                </div>
                              </div>
                            </div>

                            {/* Right detailed panel (Error details or prompt overview) */}
                            <div className="md:col-span-8 flex flex-col h-full justify-between">
                              {row.status === 'FAILED' ? (
                                <div className="bg-error-container/10 border border-error/20 rounded-2xl p-5 h-full">
                                  <h5 className="text-xs font-bold uppercase tracking-wider text-error mb-2 flex items-center gap-1.5">
                                    <span className="material-symbols-outlined text-sm">warning</span> 
                                    Execution Error Code
                                  </h5>
                                  <pre className="text-xs font-mono text-error/90 bg-error-container/20 p-4 rounded-xl overflow-x-auto whitespace-pre-wrap break-all leading-relaxed max-h-[160px] overflow-y-auto">
                                    {row.error_message || "Telemetry capture: Empty error message logged from API service."}
                                  </pre>
                                </div>
                              ) : (
                                <div className="bg-primary-container/5 border border-primary/10 rounded-2xl p-5 h-full flex flex-col justify-between">
                                  <div>
                                    <h5 className="text-xs font-bold uppercase tracking-wider text-primary mb-2 flex items-center gap-1.5">
                                      <span className="material-symbols-outlined text-sm">task_alt</span> 
                                      Call Telemetry Log
                                    </h5>
                                    <p className="text-xs text-on-surface-variant leading-relaxed">
                                      This request was completed successfully in the AI Orchestration layer. Prompt context was synthesized with RAG engine artifacts. No errors were detected during token generation.
                                    </p>
                                  </div>
                                  
                                  {/* Progress bar visual for tokens inside card */}
                                  <div className="mt-4 pt-4 border-t border-outline-variant/10">
                                    <div className="flex justify-between text-[9px] font-bold text-on-surface-variant uppercase mb-1.5">
                                      <span>Ratio Split ({row.prompt_tokens} vs {row.completion_tokens} tokens)</span>
                                    </div>
                                    <div className="w-full h-2.5 bg-black/5 rounded-full overflow-hidden flex">
                                      <div className="bg-primary h-full" style={{ width: `${(row.prompt_tokens / Math.max(row.total_tokens_used, 1)) * 100}%` }} />
                                      <div className="bg-primary/50 h-full" style={{ width: `${(row.completion_tokens / Math.max(row.total_tokens_used, 1)) * 100}%` }} />
                                    </div>
                                  </div>
                                </div>
                              )}
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}

              {currentRows.length === 0 && (
                <tr>
                  <td colSpan="7" className="px-6 py-16 text-center text-on-surface-variant font-medium">
                    <span className="material-symbols-outlined text-4xl opacity-30 block mb-2">filter_list_off</span>
                    No telemetry logs match the selected filter criteria.
                    <button 
                      onClick={handleResetFilters}
                      className="mt-3 block mx-auto text-xs text-primary font-bold hover:underline cursor-pointer"
                    >
                      Reset Filter Criteria
                    </button>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* PAGINATION CONTROLS */}
        {sortedMetrics.length > 0 && (
          <div className="px-6 py-4 bg-surface-container-low/40 border-t border-outline-variant/20 flex flex-col sm:flex-row items-center justify-between gap-4 font-manrope font-semibold text-xs text-on-surface-variant">
            
            {/* Rows Per Page dropdown */}
            <div className="flex items-center gap-2">
              <span>Show</span>
              <select
                value={rowsPerPage}
                onChange={(e) => { setRowsPerPage(Number(e.target.value)); setCurrentPage(1); }}
                className="px-2.5 py-1.5 border border-outline-variant/40 bg-white text-on-surface font-bold rounded-lg focus:outline-none cursor-pointer"
              >
                <option value={5}>5 Rows</option>
                <option value={10}>10 Rows</option>
                <option value={25}>25 Rows</option>
                <option value={50}>50 Rows</option>
              </select>
              <span>per page</span>
            </div>

            {/* Page navigation */}
            <div className="flex items-center gap-4">
              <button
                onClick={() => setCurrentPage(prev => Math.max(prev - 1, 1))}
                disabled={currentPage === 1}
                className="p-1.5 rounded-lg border border-outline-variant/30 bg-white hover:bg-surface-container transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              >
                <span className="material-symbols-outlined text-base block">chevron_left</span>
              </button>
              
              <span>Page <strong className="text-on-surface">{currentPage}</strong> of <strong className="text-on-surface">{totalPages}</strong></span>
              
              <button
                onClick={() => setCurrentPage(prev => Math.min(prev + 1, totalPages))}
                disabled={currentPage === totalPages}
                className="p-1.5 rounded-lg border border-outline-variant/30 bg-white hover:bg-surface-container transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              >
                <span className="material-symbols-outlined text-base block">chevron_right</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function MetricsLoginScreen({ onAuthSuccess }) {
  const [username, setUsername] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [error, setError] = React.useState('');

  const handleSubmit = (e) => {
    e.preventDefault();
    if (username === 'admin' && password === 'admin') {
      onAuthSuccess();
    } else {
      setError('Invalid username or password. Please try again.');
    }
  };

  return (
    <div className="max-w-md mx-auto my-12 bg-white/40 backdrop-blur-xl rounded-3xl p-8 shadow-[0_8px_32px_rgba(0,0,0,0.05)] border border-white/60 flex flex-col gap-6 text-on-surface">
      <div className="text-center">
        <div className="w-16 h-16 mx-auto bg-primary/10 rounded-2xl flex items-center justify-center text-primary mb-4 shadow-inner">
          <span className="material-symbols-outlined text-3xl">lock</span>
        </div>
        <h2 className="text-2xl font-black font-manrope tracking-tight">AI Metrics Access</h2>
        <p className="text-xs text-on-surface-variant/75 mt-1 font-medium">Please authenticate to access the AI telemetry logs.</p>
      </div>

      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-bold text-on-surface-variant uppercase tracking-wider">Username</label>
          <input 
            type="text" 
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            className="w-full bg-white/50 border border-outline-variant/30 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:border-primary/50 transition-colors font-medium"
            placeholder="admin"
            required
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-bold text-on-surface-variant uppercase tracking-wider">Password</label>
          <input 
            type="password" 
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full bg-white/50 border border-outline-variant/30 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:border-primary/50 transition-colors font-medium"
            placeholder="••••••••"
            required
          />
        </div>

        {error && (
          <div className="bg-error/10 border border-error/20 text-error rounded-xl p-3 text-xs font-semibold flex items-center gap-2">
            <span className="material-symbols-outlined text-sm">error</span>
            {error}
          </div>
        )}

        <button 
          type="submit" 
          className="mt-2 w-full py-3 bg-primary text-white text-sm font-bold rounded-xl shadow-lg hover:opacity-95 transition-opacity cursor-pointer flex items-center justify-center gap-2"
        >
          <span className="material-symbols-outlined text-sm">vpn_key</span> Authenticate
        </button>
      </form>
    </div>
  );
}

function RulesetConfiguratorScreen({ report, scanId }) {
  const [rules, setRules] = React.useState([]);
  const [totalRules, setTotalRules] = React.useState(0);
  const [page, setPage] = React.useState(1);
  const [search, setSearch] = React.useState('');
  const [category, setCategory] = React.useState('All');
  const [selectedRule, setSelectedRule] = React.useState(null);
  
  const [files, setFiles] = React.useState([]);
  const [selectedFile, setSelectedFile] = React.useState('');
  
  const [isLoadingRules, setIsLoadingRules] = React.useState(false);
  const [isLoadingFiles, setIsLoadingFiles] = React.useState(false);
  const [isAnalyzing, setIsAnalyzing] = React.useState(false);
  
  const [analysisResult, setAnalysisResult] = React.useState(null);
  const [analysisError, setAnalysisError] = React.useState(null);
  
  // Custom rule form
  const [customText, setCustomText] = React.useState('');
  const [customSeverity, setCustomSeverity] = React.useState('Medium');
  const [customCategory, setCustomCategory] = React.useState('Best Practices');
  const [customComponent, setCustomComponent] = React.useState('General');
  const [customRemediation, setCustomRemediation] = React.useState('');
  const [isTraining, setIsTraining] = React.useState(false);
  const [trainingSuccess, setTrainingSuccess] = React.useState(false);
  const [trainingError, setTrainingError] = React.useState(null);
  
  const [activeRightTab, setActiveRightTab] = React.useState('audit'); // 'audit' or 'custom'

  // Fetch rules from backend
  const fetchRules = async () => {
    setIsLoadingRules(true);
    try {
      const res = await axios.get(`${API_BASE_URL}/rules`, {
        params: {
          page: page,
          size: 10,
          search: search || undefined,
          category: category === 'All' ? undefined : category
        }
      });
      setRules(res.data.rules);
      setTotalRules(res.data.total);
    } catch (err) {
      console.error("Failed to fetch rules", err);
    } finally {
      setIsLoadingRules(false);
    }
  };

  // Fetch files in scanned project
  const fetchProjectFiles = async () => {
    setIsLoadingFiles(true);
    try {
      const res = await axios.get(`${API_BASE_URL}/report/${scanId}/files`);
      setFiles(res.data.files);
      if (res.data.files.length > 0) {
        setSelectedFile(res.data.files[0]);
      }
    } catch (err) {
      console.error("Failed to fetch project files", err);
    } finally {
      setIsLoadingFiles(false);
    }
  };

  React.useEffect(() => {
    fetchRules();
  }, [page, category]);

  React.useEffect(() => {
    if (scanId) {
      fetchProjectFiles();
    }
  }, [scanId]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setPage(1);
    fetchRules();
  };

  const handleTrainCustomRule = async (e) => {
    e.preventDefault();
    if (!customText.trim()) {
      setTrainingError("Rule description is required");
      return;
    }
    setIsTraining(true);
    setTrainingError(null);
    setTrainingSuccess(false);
    try {
      const res = await axios.post(`${API_BASE_URL}/rules`, {
        rule_text: customText,
        severity: customSeverity,
        category: customCategory,
        component: customComponent,
        remediation: customRemediation || "Follow architectural standards."
      });
      
      setTrainingSuccess(true);
      // Reset form
      setCustomText('');
      setCustomRemediation('');
      
      // Auto select the new custom rule
      setSelectedRule(res.data);
      // Switch back to auditor tab
      setActiveRightTab('audit');
      // Refresh list
      setPage(1);
      fetchRules();
    } catch (err) {
      setTrainingError(err.response?.data?.detail || "Failed to train custom rule. Check server log.");
    } finally {
      setIsTraining(false);
    }
  };

  const handleAnalyzeFile = async () => {
    if (!selectedFile) {
      setAnalysisError("Please select a file to analyze");
      return;
    }
    if (!selectedRule) {
      setAnalysisError("Please select a rule to apply");
      return;
    }
    setIsAnalyzing(true);
    setAnalysisResult(null);
    setAnalysisError(null);
    try {
      const res = await axios.post(`${API_BASE_URL}/analyze-file-with-rule`, {
        scan_id: scanId,
        file_path: selectedFile,
        rule_id: selectedRule.rule_id
      });
      setAnalysisResult(res.data);
    } catch (err) {
      setAnalysisError(err.response?.data?.detail || "Analysis failed. Check your network or LLM server.");
    } finally {
      setIsAnalyzing(false);
    }
  };

  const totalPages = Math.ceil(totalRules / 10) || 1;

  // Renders AI suggestion text with code block support
  const renderCodeFix = (text) => {
    if (!text) return null;
    const parts = [];
    const codeBlockRegex = /```(\w*)\n?([\s\S]*?)```/g;
    let lastIndex = 0;
    let match;
    let key = 0;
    while ((match = codeBlockRegex.exec(text)) !== null) {
      if (match.index > lastIndex) {
        parts.push(<span key={key++}>{text.slice(lastIndex, match.index)}</span>);
      }
      const code = match[2].trim();
      parts.push(
        <div key={key++} className="mt-2 mb-2">
          <div className="flex items-center justify-between bg-slate-800 rounded-t-lg px-3 py-1.5">
            <span className="text-[9px] font-mono font-bold text-slate-300 uppercase tracking-widest">Suggested Code Fix</span>
            <button
              onClick={() => navigator.clipboard.writeText(code)}
              className="text-[9px] text-slate-400 hover:text-white flex items-center gap-1 transition-colors"
            >
              <span className="material-symbols-outlined text-[12px]">content_copy</span> Copy
            </button>
          </div>
          <pre className="bg-slate-900 rounded-b-lg px-4 py-3 overflow-x-auto text-[11px] font-mono text-green-300 leading-relaxed">{code}</pre>
        </div>
      );
      lastIndex = match.index + match[0].length;
    }
    if (lastIndex < text.length) {
      parts.push(<span key={key++}>{text.slice(lastIndex)}</span>);
    }
    return <div className="whitespace-pre-line text-xs leading-relaxed text-on-surface-variant">{parts}</div>;
  };

  return (
    <div className="font-manrope animate-[fadeIn_0.5s_ease-out] w-full max-w-6xl mx-auto pb-24">
      {/* HEADER SECTION */}
      <div className="mb-8 flex items-center gap-4">
        <div className="w-14 h-14 rounded-2xl bg-primary/10 flex items-center justify-center text-primary shadow-sm">
          <span className="material-symbols-outlined text-3xl">rule</span>
        </div>
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight text-on-surface">Ruleset Configurator</h1>
          <p className="text-on-surface-variant text-sm font-medium">Explore vector DB rules, add custom signatures, and run targeted audits on specific project files.</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        
        {/* LEFT COLUMN: RULES DIRECTORY */}
        <div className="lg:col-span-7 bg-surface-container-lowest border border-outline-variant/30 rounded-3xl p-6 shadow-sm flex flex-col justify-between min-h-[600px]">
          <div>
            <div className="flex justify-between items-center mb-6">
              <h3 className="text-lg font-bold text-on-surface flex items-center gap-2">
                <span className="material-symbols-outlined text-primary">folder_open</span>
                Rules Directory ({totalRules})
              </h3>
            </div>

            {/* Filter Bar */}
            <form onSubmit={handleSearchSubmit} className="grid grid-cols-1 sm:grid-cols-12 gap-3 mb-6">
              <div className="sm:col-span-7 relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 material-symbols-outlined text-on-surface-variant/75 text-sm">search</span>
                <input
                  type="text"
                  placeholder="Search rules, IDs, components..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full pl-9 pr-4 py-2 border border-outline-variant/40 bg-surface-container-low text-on-surface text-xs font-bold rounded-xl focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-all font-manrope"
                />
              </div>
              
              <div className="sm:col-span-3">
                <select
                  value={category}
                  onChange={(e) => { setCategory(e.target.value); setPage(1); }}
                  className="w-full px-3 py-2 border border-outline-variant/40 bg-white text-on-surface text-xs font-bold rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/20 appearance-none cursor-pointer"
                >
                  <option value="All">All Categories</option>
                  {['Security', 'Reliability', 'Maintainability', 'Performance', 'Complexity', 'Duplication', 'Best Practices', 'Error Handling'].map(cat => (
                    <option key={cat} value={cat}>{cat}</option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <button type="submit" className="w-full py-2 bg-primary text-white text-xs font-bold rounded-xl shadow-md hover:bg-primary/95 transition-colors">Search</button>
              </div>
            </form>

            {/* Rules List */}
            {isLoadingRules ? (
              <div className="flex flex-col items-center justify-center py-20 text-primary gap-3">
                <span className="material-symbols-outlined animate-spin text-4xl">sync</span>
                <span className="text-sm font-semibold">Loading vector ruleset...</span>
              </div>
            ) : rules.length === 0 ? (
              <div className="text-center py-20 text-on-surface-variant">
                <span className="material-symbols-outlined text-4xl opacity-30 block mb-2">filter_list_off</span>
                No rules found matching search criteria.
              </div>
            ) : (
              <div className="space-y-3 max-h-[500px] overflow-y-auto pr-1">
                {rules.map((rule) => {
                  const isSelected = selectedRule?.rule_id === rule.rule_id;
                  
                  const severityColors = {
                    Critical: 'bg-error-container/20 text-error border-error/30',
                    High: 'bg-error-container/10 text-error border-error/20',
                    Medium: 'bg-tertiary-container/20 text-tertiary border-tertiary/30',
                    Low: 'bg-primary-container/20 text-primary border-primary/30'
                  };
                  const colorClass = severityColors[rule.severity] || 'bg-surface-variant text-on-surface';

                  return (
                    <div
                      key={rule.rule_id}
                      onClick={() => { setSelectedRule(rule); setAnalysisResult(null); setAnalysisError(null); }}
                      className={`p-4 rounded-2xl border transition-all cursor-pointer flex flex-col gap-2 ${
                        isSelected 
                          ? 'border-primary bg-primary/[0.02] shadow-sm' 
                          : 'border-outline-variant/30 bg-white hover:border-primary/50 hover:bg-surface-variant/60'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-black text-on-surface-variant">{rule.rule_id}</span>
                          <span className="text-[10px] font-bold text-on-surface-variant">•</span>
                          <span className="text-[10px] font-bold text-on-surface-variant bg-surface-container px-2 py-0.5 rounded-full">{rule.component}</span>
                        </div>
                        <span className={`text-[9px] font-black uppercase tracking-wider px-2 py-0.5 border rounded-full ${colorClass}`}>{rule.severity}</span>
                      </div>
                      
                      <p className="text-xs text-on-surface font-semibold leading-relaxed line-clamp-2">{rule.rule_text}</p>
                      
                      <div className="flex justify-between items-center mt-1 text-[10px] font-bold text-on-surface-variant opacity-75">
                        <span className="flex items-center gap-1">
                          <span className="material-symbols-outlined text-sm text-primary">category</span>
                          {rule.category}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between border-t border-outline-variant/20 pt-4 mt-6 text-xs font-semibold text-on-surface-variant">
              <span>Page <strong className="text-on-surface">{page}</strong> of <strong className="text-on-surface">{totalPages}</strong></span>
              <div className="flex gap-2">
                <button
                  disabled={page === 1}
                  onClick={() => setPage(p => Math.max(p - 1, 1))}
                  className="px-3 py-1.5 rounded-lg border border-outline-variant/30 bg-white hover:bg-surface-container transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer flex items-center"
                >
                  <span className="material-symbols-outlined text-sm">chevron_left</span> Prev
                </button>
                <button
                  disabled={page === totalPages}
                  onClick={() => setPage(p => Math.min(p + 1, totalPages))}
                  className="px-3 py-1.5 rounded-lg border border-outline-variant/30 bg-white hover:bg-surface-container transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer flex items-center"
                >
                  Next <span className="material-symbols-outlined text-sm">chevron_right</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* RIGHT COLUMN: DETAIL / AUDIT / CREATE */}
        <div className="lg:col-span-5 flex flex-col gap-6">
          
          {/* Tab Selector */}
          <div className="bg-surface-container-lowest border border-outline-variant/30 rounded-3xl p-1 flex gap-1 shadow-sm">
            <button
              onClick={() => setActiveRightTab('audit')}
              className={`flex-1 py-3 text-center rounded-2xl text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${activeRightTab === 'audit' ? 'bg-primary text-white shadow-sm' : 'text-on-surface-variant hover:text-primary'}`}
            >
              <span className="material-symbols-outlined text-base">verified_user</span>
              Run Rule Audit
            </button>
            <button
              onClick={() => setActiveRightTab('custom')}
              className={`flex-1 py-3 text-center rounded-2xl text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${activeRightTab === 'custom' ? 'bg-primary text-white shadow-sm' : 'text-on-surface-variant hover:text-primary'}`}
            >
              <span className="material-symbols-outlined text-base">edit_note</span>
              Create Custom Rule
            </button>
          </div>

          {/* TAB 1: RUN AUDIT PANEL */}
          {activeRightTab === 'audit' && (
            <div className="bg-surface-container-lowest border border-outline-variant/30 rounded-3xl p-6 shadow-sm flex flex-col gap-6 min-h-[500px]">
              <div>
                <h3 className="text-lg font-bold text-on-surface mb-2 flex items-center gap-2">
                  <span className="material-symbols-outlined text-primary">search_check</span>
                  Auditor Panel
                </h3>
                <p className="text-xs text-on-surface-variant leading-relaxed">Select a rule from the list on the left, select a project file below, and click analyze to check for specific compliance issues.</p>
              </div>

              {selectedRule ? (
                <div className="p-4 bg-surface-variant border border-outline-variant/30 rounded-2xl flex flex-col gap-2">
                  <div className="flex items-center justify-between text-[10px] font-bold text-on-surface-variant">
                    <span>SELECTED RULE: {selectedRule.rule_id}</span>
                    <span className="uppercase text-primary font-black bg-primary/10 px-2 py-0.5 rounded-full">{selectedRule.severity}</span>
                  </div>
                  <h4 className="text-xs font-bold text-on-surface leading-relaxed">{selectedRule.rule_text}</h4>
                  <div className="text-[10px] text-on-surface-variant italic mt-1">
                    <strong>Remediation:</strong> {selectedRule.remediation}
                  </div>
                </div>
              ) : (
                <div className="p-6 border border-dashed border-outline-variant rounded-2xl text-center text-xs font-bold text-on-surface-variant">
                  <span className="material-symbols-outlined text-3xl opacity-30 block mb-1">arrow_back</span>
                  Please select a rule from the directory
                </div>
              )}

              {/* File Selection Dropdown */}
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-bold text-on-surface-variant uppercase tracking-wider">Select File to Audit</label>
                {isLoadingFiles ? (
                  <div className="text-xs font-bold text-on-surface-variant">Loading project files...</div>
                ) : files.length === 0 ? (
                  <div className="text-xs text-error font-bold">No files available. Verify project scan is active.</div>
                ) : (
                  <div className="relative">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 material-symbols-outlined text-primary text-base">description</span>
                    <select
                      value={selectedFile}
                      onChange={(e) => { setSelectedFile(e.target.value); setAnalysisResult(null); setAnalysisError(null); }}
                      className="w-full pl-10 pr-8 py-3 rounded-xl border border-outline bg-white text-on-surface text-xs font-bold focus:outline-none focus:ring-2 focus:ring-primary/20 appearance-none cursor-pointer"
                    >
                      {files.map(file => (
                        <option key={file} value={file}>{file}</option>
                      ))}
                    </select>
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 material-symbols-outlined text-on-surface-variant pointer-events-none">expand_more</span>
                  </div>
                )}
              </div>

              {/* Execute Button */}
              <button
                onClick={handleAnalyzeFile}
                disabled={!selectedRule || !selectedFile || isAnalyzing}
                className="w-full py-3 premium-gradient text-white text-xs font-bold rounded-xl shadow-lg hover:opacity-95 transition-opacity disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 cursor-pointer"
              >
                {isAnalyzing ? (
                  <>
                    <span className="material-symbols-outlined animate-spin text-sm">sync</span>
                    AI Analyzing Code...
                  </>
                ) : (
                  <>
                    <span className="material-symbols-outlined text-sm">play_arrow</span>
                    Analyze File with Rule
                  </>
                )}
              </button>

              {/* Analysis Results Display */}
              <div className="border-t border-outline-variant/20 pt-4 mt-2 flex-1 flex flex-col">
                <h4 className="text-xs font-bold text-on-surface-variant uppercase tracking-wider mb-3">Audit Results</h4>
                
                {isAnalyzing && (
                  <div className="flex-1 flex flex-col items-center justify-center py-12 text-center text-primary gap-3 animate-pulse">
                    <div className="w-12 h-12 bg-primary/10 rounded-full flex items-center justify-center text-primary animate-spin">
                      <span className="material-symbols-outlined">psychology</span>
                    </div>
                    <p className="text-xs font-bold text-on-surface">Auditing file content against rule...</p>
                    <p className="text-[10px] text-on-surface-variant max-w-xs leading-relaxed">This process invokes the LLM to inspect configuration structures and logic trees.</p>
                  </div>
                )}

                {analysisError && (
                  <div className="bg-error-container/10 border border-error/20 text-error rounded-xl p-4 text-xs font-semibold flex items-start gap-2.5">
                    <span className="material-symbols-outlined text-lg">error</span>
                    <div>
                      <div className="font-extrabold uppercase text-[10px] tracking-wider mb-0.5">Execution Failed</div>
                      <div>{analysisError}</div>
                    </div>
                  </div>
                )}

                {!isAnalyzing && !analysisError && analysisResult && (
                  <div className="flex-grow flex flex-col gap-4 animate-[fadeIn_0.3s_ease-out]">
                    {analysisResult.violates === false ? (
                      <div className="bg-green-500/10 border border-green-500/30 text-green-700 rounded-xl p-4 flex items-start gap-3">
                        <span className="material-symbols-outlined text-xl text-green-600 mt-0.5">check_circle</span>
                        <div>
                          <h5 className="font-bold text-xs">Code Complies with Rule</h5>
                          <p className="text-[10px] text-green-600/90 font-medium mt-0.5">No violations were identified for the selected rule in this file.</p>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-col gap-3">
                        <div className="bg-error-container/10 border border-error/20 text-error rounded-xl p-4 flex items-start gap-3">
                          <span className="material-symbols-outlined text-xl text-error mt-0.5 font-bold">warning</span>
                          <div>
                            <h5 className="font-bold text-xs">Rule Violation Detected</h5>
                            <p className="text-[10px] text-error/90 font-medium mt-0.5">The auditor found {analysisResult.issues?.length || 1} issues in the selected file.</p>
                          </div>
                        </div>

                        {/* List of custom issues */}
                        {(analysisResult.issues || []).map((issue, idx) => (
                          <div key={idx} className="p-4 border border-outline-variant/30 rounded-xl bg-white space-y-3 shadow-sm">
                            <div className="flex items-center justify-between text-[10px] font-bold text-on-surface-variant">
                              <span>ISSUE DETAIL</span>
                              {issue.line_number && (
                                <span className="bg-surface-container text-on-surface-variant px-2 py-0.5 rounded border border-outline-variant/30 font-mono">
                                  Line {issue.line_number}
                                </span>
                              )}
                            </div>
                            <p className="text-xs font-bold text-on-surface leading-relaxed">{issue.description}</p>
                            
                            {issue.fix_suggestion && (
                              <div className="pt-2 border-t border-outline-variant/10">
                                {renderCodeFix(issue.fix_suggestion)}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {!isAnalyzing && !analysisError && !analysisResult && (
                  <div className="flex-1 flex flex-col items-center justify-center py-16 text-center text-on-surface-variant/40">
                    <span className="material-symbols-outlined text-4xl opacity-20 mb-2">assessment</span>
                    <p className="text-xs font-bold">No Analysis Run Yet</p>
                    <p className="text-[10px] max-w-xs mt-1 leading-relaxed">Choose a rule, pick a code file from the scanned project, and run the validator.</p>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: CREATE CUSTOM RULE PANEL */}
          {activeRightTab === 'custom' && (
            <form onSubmit={handleTrainCustomRule} className="bg-surface-container-lowest border border-outline-variant/30 rounded-3xl p-6 shadow-sm flex flex-col gap-5 min-h-[500px]">
              <div>
                <h3 className="text-lg font-bold text-on-surface mb-2 flex items-center gap-2">
                  <span className="material-symbols-outlined text-primary">add_moderator</span>
                  Train Custom Rule
                </h3>
                <p className="text-xs text-on-surface-variant leading-relaxed">Enter a custom compliance standard or threat signature. This will generate embeddings, update the FAISS index, and retrain your local Vector DB instantly.</p>
              </div>

              {/* Form inputs */}
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-bold text-on-surface-variant uppercase tracking-wider">Rule Description *</label>
                <textarea
                  required
                  rows="3"
                  placeholder="e.g. Ensure that HTTP Request idle connection timeout is externalized using p() properties to prevent socket exhaustion during scaling."
                  value={customText}
                  onChange={(e) => setCustomText(e.target.value)}
                  className="w-full p-3 border border-outline bg-white text-on-surface text-xs font-bold rounded-xl focus:outline-none focus:border-primary transition-all font-manrope leading-relaxed"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-bold text-on-surface-variant uppercase tracking-wider">Severity</label>
                  <select
                    value={customSeverity}
                    onChange={(e) => setCustomSeverity(e.target.value)}
                    className="w-full px-3 py-2.5 border border-outline bg-white text-on-surface text-xs font-bold rounded-xl focus:outline-none cursor-pointer"
                  >
                    <option value="Critical">Critical</option>
                    <option value="High">High</option>
                    <option value="Medium">Medium</option>
                    <option value="Low">Low</option>
                  </select>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-bold text-on-surface-variant uppercase tracking-wider">Category</label>
                  <select
                    value={customCategory}
                    onChange={(e) => setCustomCategory(e.target.value)}
                    className="w-full px-3 py-2.5 border border-outline bg-white text-on-surface text-xs font-bold rounded-xl focus:outline-none cursor-pointer"
                  >
                    {['Security', 'Reliability', 'Maintainability', 'Performance', 'Complexity', 'Duplication', 'Best Practices', 'Error Handling'].map(cat => (
                      <option key={cat} value={cat}>{cat}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-bold text-on-surface-variant uppercase tracking-wider">Target Component</label>
                <input
                  type="text"
                  placeholder="e.g. HTTP Request (General if applicable to any component)"
                  value={customComponent}
                  onChange={(e) => setCustomComponent(e.target.value)}
                  className="w-full px-3 py-2.5 border border-outline bg-white text-on-surface text-xs font-bold rounded-xl focus:outline-none focus:border-primary transition-all font-manrope"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-bold text-on-surface-variant uppercase tracking-wider">Remediation Guideline</label>
                <textarea
                  rows="2"
                  placeholder="e.g. Replace hardcoded timeout integer with placeholder ${http.idleTimeout}"
                  value={customRemediation}
                  onChange={(e) => setCustomRemediation(e.target.value)}
                  className="w-full p-3 border border-outline bg-white text-on-surface text-xs font-bold rounded-xl focus:outline-none focus:border-primary transition-all font-manrope leading-relaxed"
                />
              </div>

              {trainingError && (
                <div className="bg-error/10 border border-error/20 text-error rounded-xl p-3 text-xs font-semibold flex items-center gap-2">
                  <span className="material-symbols-outlined text-sm">error</span>
                  {trainingError}
                </div>
              )}

              {trainingSuccess && (
                <div className="bg-green-500/10 border border-green-500/20 text-green-700 rounded-xl p-3 text-xs font-semibold flex items-center gap-2">
                  <span className="material-symbols-outlined text-sm">check_circle</span>
                  Custom rule added and Vector DB trained successfully!
                </div>
              )}

              <button
                type="submit"
                disabled={isTraining}
                className="w-full py-3 premium-gradient text-white text-xs font-bold rounded-xl shadow-lg hover:opacity-95 transition-opacity disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 cursor-pointer mt-2"
              >
                {isTraining ? (
                  <>
                    <span className="material-symbols-outlined animate-spin text-sm">sync</span>
                    Generating Embeddings & Re-indexing...
                  </>
                ) : (
                  <>
                    <span className="material-symbols-outlined text-sm">school</span>
                    Train Vector DB & Save Rule
                  </>
                )}
              </button>
            </form>
          )}

        </div>

      </div>
    </div>
  );
}


function PropertiesCompareScreen({ report, scanId }) {
  const analysis = report?.properties_analysis || { files: [], duplicates: [], unresolved_references: [] };

  const standardFiles = analysis.files.filter(f => f.type === 'standard');
  const commonFiles = analysis.files.filter(f => f.type === 'common');

  const getBasename = (path) => path ? path.split(/[\\/]/).pop() : 'Unknown';

  return (
    <div className="flex-1 overflow-auto bg-surface-container-lowest font-manrope animate-[fadeIn_0.5s_ease-out]">
      {/* Top Header Banner */}
      <div className="bg-surface-container-low flex flex-wrap items-center px-8 py-4 border-b border-surface-variant flex-shrink-0 gap-4">
        <div className="flex items-center gap-3">
          <span className="material-symbols-outlined text-primary text-2xl">compare</span>
          <div>
            <h2 className="text-xl font-extrabold text-on-surface">Properties Audit & Comparison</h2>
            <p className="text-xs text-on-surface-variant font-medium">Verify property segregation consistency, redundancies, and resolution safety.</p>
          </div>
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-8 py-8 space-y-8 pb-24">
        {/* Scanned Files Summary Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="bg-white border border-outline-variant/60 rounded-3xl p-6 shadow-sm flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-primary/10 flex items-center justify-center text-primary">
              <span className="material-symbols-outlined">settings</span>
            </div>
            <div>
              <span className="text-[10px] font-black text-slate-400 uppercase tracking-wider block">Standard Properties</span>
              <span className="text-2xl font-black text-slate-800">{standardFiles.length} files</span>
              <span className="text-xs text-slate-500 font-semibold block mt-0.5">e.g. dev-properties.yaml</span>
            </div>
          </div>

          <div className="bg-white border border-outline-variant/60 rounded-3xl p-6 shadow-sm flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-green-500/10 flex items-center justify-center text-green-600">
              <span className="material-symbols-outlined">public</span>
            </div>
            <div>
              <span className="text-[10px] font-black text-slate-400 uppercase tracking-wider block">Common Configurations</span>
              <span className="text-2xl font-black text-slate-800">{commonFiles.length} files</span>
              <span className="text-xs text-slate-500 font-semibold block mt-0.5">e.g. properties.yaml</span>
            </div>
          </div>
        </div>

        {/* 1. Missing Keys Card */}
        <div className="bg-white border border-outline-variant/60 rounded-3xl shadow-sm overflow-hidden">
          <div className="bg-slate-50 border-b border-slate-100 px-6 py-4 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-yellow-600">warning</span>
              <h3 className="text-base font-extrabold text-slate-800">Environment Drift & Missing Keys</h3>
            </div>
            <span className="text-xs font-bold text-yellow-700 bg-yellow-50 border border-yellow-100 px-2 py-0.5 rounded-full">
              Drift Check
            </span>
          </div>
          <div className="p-6 space-y-6">
            <p className="text-sm text-slate-600 font-semibold leading-relaxed font-manrope">
              Below is a list of configuration keys that are present in some environment files but missing in others. Ensure these are defined in all environments to prevent runtime failures.
            </p>
            {analysis.drift_issues && analysis.drift_issues.length > 0 ? (
              <div className="space-y-4 max-h-[400px] overflow-y-auto pr-2">
                {analysis.drift_issues.map((drift, idx) => (
                  <div key={idx} className="border border-slate-100 rounded-2xl p-4 bg-slate-50/30 flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="flex-1 min-w-0">
                      <span className="text-sm font-mono font-bold text-slate-800 block truncate" title={drift.key}>
                        {drift.key}
                      </span>
                    </div>
                    <div className="flex flex-col gap-1.5 flex-shrink-0 text-xs">
                      <div className="flex flex-wrap items-center gap-1 justify-end">
                        <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest mr-1">Found in:</span>
                        {drift.defined_in.map((f, fIdx) => (
                          <span key={fIdx} className="bg-green-50 text-green-700 border border-green-100 px-2 py-0.5 rounded font-mono text-[10px] font-bold">
                            {f.replace('-properties.yaml', '').replace('.yaml', '')}
                          </span>
                        ))}
                      </div>
                      <div className="flex flex-wrap items-center gap-1 justify-end">
                        <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest mr-1">Missing in:</span>
                        {drift.missing_in.map((f, fIdx) => (
                          <span key={fIdx} className="bg-red-50 text-red-700 border border-red-100 px-2 py-0.5 rounded font-mono text-[10px] font-bold animate-pulse">
                            {f.replace('-properties.yaml', '').replace('.yaml', '')}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="bg-green-50 border border-green-100 text-green-700 rounded-2xl p-6 text-center flex flex-col items-center gap-2">
                <span className="material-symbols-outlined text-3xl">check_circle</span>
                <p className="text-sm font-bold">No environment drift issues found!</p>
                <p className="text-xs opacity-80 font-manrope">All standard configuration keys are synchronized across dev, test, prod, and accint.</p>
              </div>
            )}
          </div>
        </div>

        {/* 2. Redundancy Analyzer Card */}
        <div className="bg-white border border-outline-variant/60 rounded-3xl shadow-sm overflow-hidden">
          <div className="bg-slate-50 border-b border-slate-100 px-6 py-4 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-blue-600">copy_all</span>
              <h3 className="text-base font-extrabold text-slate-800">Common Redundancy Analyzer (Duplicates)</h3>
            </div>
            <span className="text-xs font-bold text-blue-700 bg-blue-50 border border-blue-100 px-2 py-0.5 rounded-full font-mono">
              {analysis.duplicates.length} duplicate(s)
            </span>
          </div>
          <div className="p-6 space-y-4">
            <p className="text-sm text-slate-600 font-semibold leading-relaxed font-manrope">
              The following key-value pairs are identical across all environment configuration files. To keep the project clean and follow DRY (Don't Repeat Yourself) principles, these values should be moved into the common configuration file (`properties.yaml`).
            </p>
            {analysis.duplicates.length > 0 ? (
              <div className="overflow-x-auto border border-slate-150 rounded-2xl max-h-96 overflow-y-auto">
                <table className="min-w-full divide-y divide-slate-100 text-left text-xs font-semibold text-slate-700">
                  <thead className="bg-slate-50 text-[10px] font-black uppercase text-slate-400 tracking-wider sticky top-0 z-10 shadow-[inset_0_-1px_0_rgba(0,0,0,0.05)]">
                    <tr>
                      <th className="px-6 py-3">Property Key</th>
                      <th className="px-6 py-3">Value</th>
                      <th className="px-6 py-3">Type</th>
                      <th className="px-6 py-3">Refactoring Recommendation</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {analysis.duplicates.map((dup, idx) => (
                      <tr key={idx} className="hover:bg-slate-50/50 transition-colors">
                        <td className="px-6 py-4 font-mono font-bold text-slate-800">{dup.key}</td>
                        <td className="px-6 py-4 font-mono text-slate-500 max-w-[200px] truncate" title={String(dup.value)}>{String(dup.value)}</td>
                        <td className="px-6 py-4">
                          <span className={`px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider rounded-full ${dup.type === 'secure' ? 'bg-orange-50 text-orange-700 border border-orange-100' : 'bg-slate-100 text-slate-600 border border-slate-200'}`}>
                            {dup.type}
                          </span>
                        </td>
                        <td className="px-6 py-4 text-xs font-semibold text-blue-600 leading-relaxed font-manrope">
                          Move to common properties file
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="bg-green-50 border border-green-100 text-green-700 rounded-2xl p-6 text-center flex flex-col items-center gap-2">
                <span className="material-symbols-outlined text-3xl">check_circle</span>
                <p className="text-sm font-bold">No redundant duplicates found!</p>
                <p className="text-xs opacity-80 font-manrope">All shared config variables are correctly separated across files.</p>
              </div>
            )}
          </div>
        </div>

        {/* 3. Code Reference Audit Card */}
        <div className="bg-white border border-outline-variant/60 rounded-3xl shadow-sm overflow-hidden">
          <div className="bg-slate-50 border-b border-slate-100 px-6 py-4 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-red-600">rule</span>
              <h3 className="text-base font-extrabold text-slate-800">Unresolved Code Placeholder References</h3>
            </div>
            <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${analysis.unresolved_references.length > 0 ? 'bg-red-50 text-red-700 border border-red-100' : 'bg-green-50 text-green-700 border border-green-100'}`}>
              {analysis.unresolved_references.length} warning(s)
            </span>
          </div>
          <div className="p-6 space-y-4">
            <p className="text-sm text-slate-600 font-semibold leading-relaxed font-manrope">
              These properties are referenced in the XML codebase (e.g. `${'{key}'}` or `p('key')`) but are not defined in any of the environment or common properties files. This will trigger deployment resolution errors.
            </p>
            {analysis.unresolved_references.length > 0 ? (
              <div className="space-y-3 max-h-96 overflow-y-auto pr-2">
                {analysis.unresolved_references.map((unres, idx) => (
                  <div key={idx} className="border border-slate-100 hover:border-red-200 rounded-2xl p-4 bg-white hover:bg-red-50/10 transition-all flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="space-y-1">
                      <span className="text-sm font-mono font-bold text-red-600 block">{unres.key}</span>
                      <span className="text-xs text-slate-500 font-semibold block font-manrope">{unres.suggestion}</span>
                    </div>
                    <div className="flex flex-col gap-1 items-end flex-shrink-0">
                      <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest block mb-1">Occurrences:</span>
                      <div className="flex flex-wrap gap-1 justify-end max-w-xs">
                        {unres.occurrences.map((occ, occIdx) => (
                          <span key={occIdx} className="text-[10px] font-mono text-slate-600 bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                            {getBasename(occ.file_path)}:L{occ.line}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="bg-green-50 border border-green-100 text-green-700 rounded-2xl p-6 text-center flex flex-col items-center gap-2">
                <span className="material-symbols-outlined text-3xl">verified</span>
                <p className="text-sm font-bold">All property references are resolved!</p>
                <p className="text-xs opacity-80 font-manrope">All placeholders used in XML files are correctly defined in property configurations.</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default App;

