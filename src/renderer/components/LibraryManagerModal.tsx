import React, { useState, useCallback, useRef, useEffect } from 'react';
import { useApp } from '../AppContext';

interface LibResult {
  name?: string;
  Name?: string;
  author?: string;
  Author?: string;
  sentence?: string;
  Sentence?: string;
  paragraph?: string;
  Paragraph?: string;
  version?: string;
  installed?: { version?: string };
  library?: {
    name?: string;
    author?: string;
    sentence?: string;
    paragraph?: string;
    version?: string;
  };
  release?: {
    version?: string;
  };
}

const IconClose = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M18 6L6 18M6 6l12 12" />
  </svg>
);

const IconLib = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" opacity="0.7">
    <path d="M4 6H2v14a2 2 0 002 2h14v-2H4V6zm16-4H8a2 2 0 00-2 2v12a2 2 0 002 2h12a2 2 0 002-2V4a2 2 0 00-2-2zm0 14H8V4h12v12z"/>
  </svg>
);

const IconSearch = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
    <circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/>
  </svg>
);

export default function LibraryManagerModal() {
  const { setShowLibraryManager, setActiveBottomTab, appendOutput } = useApp();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<LibResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [installingName, setInstallingName] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const handleSearch = useCallback(async () => {
    const q = query.trim();
    if (!q) return;
    setLoading(true);
    try {
      const data: LibResult[] = await window.electronAPI.searchLibs({ query: q });
      setResults(data);
    } catch {
      setResults([]);
    }
    setLoading(false);
  }, [query]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') handleSearch();
    if (e.key === 'Escape') setShowLibraryManager(false);
  };

  const handleInstall = async (libName: string) => {
    setInstallingName(libName);
    setActiveBottomTab('output');
    try {
      await window.electronAPI.installLib({ library: libName });
      handleSearch();
    } catch (e: any) {
      appendOutput(`\n❌ Install error: ${e.message}\n`);
    }
    setInstallingName(null);
  };

  const getLibName = (lib: LibResult) => lib.library?.name || lib.name || lib.Name || '';
  const getLibAuthor = (lib: LibResult) => lib.library?.author || lib.author || lib.Author || '';
  const getLibSentence = (lib: LibResult) => lib.library?.sentence || lib.sentence || lib.Sentence || '';
  const getLibVersion = (lib: LibResult) => lib.release?.version || lib.library?.version || lib.version || '';
  const isLibInstalled = (lib: LibResult) => !!lib.installed;

  return (
    <div className="manager-overlay" onClick={() => setShowLibraryManager(false)}>
      <div className="manager-modal" onClick={e => e.stopPropagation()}>
        {/* Header */}
        <div className="manager-header">
          <div className="manager-title">
            <IconLib />
            <h2>Library Manager</h2>
          </div>
          <button className="manager-close" onClick={() => setShowLibraryManager(false)}>
            <IconClose />
          </button>
        </div>

        {/* Search */}
        <div className="manager-search">
          <div className="manager-search-icon"><IconSearch /></div>
          <input
            ref={inputRef}
            id="library-manager-search"
            type="text"
            placeholder="Search libraries… e.g. DHT, Servo, WiFi"
            value={query}
            onChange={e => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            className="manager-search-input"
          />
          <button
            className="manager-search-btn"
            onClick={handleSearch}
            disabled={loading || !query.trim()}
          >
            {loading ? <span className="spinner accent" style={{ width: 12, height: 12 }} /> : 'Search'}
          </button>
        </div>

        {/* Results */}
        <div className="manager-results">
          {results.length === 0 && !loading && (
            <div className="manager-empty">
              <p>Search for Arduino libraries to install.</p>
              <p style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                Results will appear here after you search.
              </p>
            </div>
          )}
          {loading && (
            <div className="manager-empty">
              <span className="spinner accent" />
              <p>Searching...</p>
            </div>
          )}
          {!loading && results.map((lib, i) => {
            const libName = getLibName(lib);
            const installed = isLibInstalled(lib);
            const isInstalling = installingName === libName;
            return (
              <div key={libName || i} className="manager-item">
                <div className="manager-item-info">
                  <div className="manager-item-name">
                    {libName}
                    {installed && (
                      <span className="manager-installed-badge">Installed</span>
                    )}
                  </div>
                  <div className="manager-item-desc">
                    {getLibSentence(lib)}
                  </div>
                  <div className="manager-item-meta">
                    {getLibAuthor(lib) && <span>by {getLibAuthor(lib)}</span>}
                    {getLibVersion(lib) && <span> · v{getLibVersion(lib)}</span>}
                  </div>
                </div>
                <button
                  className={`manager-install-btn ${installed ? 'installed' : ''}`}
                  disabled={isInstalling}
                  onClick={() => handleInstall(libName)}
                >
                  {isInstalling
                    ? <><span className="spinner" style={{ width: 11, height: 11 }} /> Installing…</>
                    : installed ? 'Update' : 'Install'
                  }
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
