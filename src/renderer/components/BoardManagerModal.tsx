import React, { useState, useCallback, useRef, useEffect } from 'react';
import { useApp } from '../AppContext';

interface CoreResult {
  id?: string;
  ID?: string;
  name?: string;
  Name?: string;
  latest?: string;
  installed?: string;
  Installed?: string;
  maintainer?: string;
  Maintainer?: string;
}

const IconClose = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M18 6L6 18M6 6l12 12" />
  </svg>
);

const IconBoard = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" opacity="0.7">
    <path d="M17 2H7a2 2 0 00-2 2v16a2 2 0 002 2h10a2 2 0 002-2V4a2 2 0 00-2-2zm-3 18H10v-1h4v1zm3-3H7V5h10v12z"/>
  </svg>
);

const IconSearch = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
    <circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/>
  </svg>
);

export default function BoardManagerModal() {
  const { setShowBoardManager, setActiveBottomTab, appendOutput } = useApp();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<CoreResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [installingId, setInstallingId] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const handleSearch = useCallback(async () => {
    const q = query.trim();
    if (!q) return;
    setLoading(true);
    try {
      const data: CoreResult[] = await window.electronAPI.searchCores({ query: q });
      setResults(data);
    } catch {
      setResults([]);
    }
    setLoading(false);
  }, [query]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') handleSearch();
    if (e.key === 'Escape') setShowBoardManager(false);
  };

  const handleInstall = async (coreId: string) => {
    setInstallingId(coreId);
    setActiveBottomTab('output');
    try {
      await window.electronAPI.installCore({ core: coreId });
      // refresh the search to update installed status
      handleSearch();
    } catch (e: any) {
      appendOutput(`\n❌ Install error: ${e.message}\n`);
    }
    setInstallingId(null);
  };

  const getCoreId = (c: CoreResult) => c.id || c.ID || '';
  const getCoreName = (c: CoreResult) => c.name || c.Name || getCoreId(c);
  const getCoreInstalled = (c: CoreResult) => c.installed || c.Installed || '';
  const getCoreMaintainer = (c: CoreResult) => c.maintainer || c.Maintainer || '';

  return (
    <div className="manager-overlay" onClick={() => setShowBoardManager(false)}>
      <div className="manager-modal" onClick={e => e.stopPropagation()}>
        {/* Header */}
        <div className="manager-header">
          <div className="manager-title">
            <IconBoard />
            <h2>Board Manager</h2>
          </div>
          <button className="manager-close" onClick={() => setShowBoardManager(false)}>
            <IconClose />
          </button>
        </div>

        {/* Search */}
        <div className="manager-search">
          <div className="manager-search-icon"><IconSearch /></div>
          <input
            ref={inputRef}
            id="board-manager-search"
            type="text"
            placeholder="Search board platforms… e.g. esp32, avr, samd"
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
              <p>Search for board platforms to install.</p>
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
          {!loading && results.map((core, i) => {
            const coreId = getCoreId(core);
            const isInstalled = !!getCoreInstalled(core);
            const isInstalling = installingId === coreId;
            return (
              <div key={coreId || i} className="manager-item">
                <div className="manager-item-info">
                  <div className="manager-item-name">
                    {getCoreName(core)}
                    {isInstalled && (
                      <span className="manager-installed-badge">Installed</span>
                    )}
                  </div>
                  <div className="manager-item-meta">
                    <span className="manager-item-id">{coreId}</span>
                    {getCoreMaintainer(core) && (
                      <span> · {getCoreMaintainer(core)}</span>
                    )}
                    {core.latest && <span> · v{core.latest}</span>}
                  </div>
                </div>
                <button
                  className={`manager-install-btn ${isInstalled ? 'installed' : ''}`}
                  disabled={isInstalling}
                  onClick={() => handleInstall(coreId)}
                >
                  {isInstalling
                    ? <><span className="spinner" style={{ width: 11, height: 11 }} /> Installing…</>
                    : isInstalled ? 'Update' : 'Install'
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
