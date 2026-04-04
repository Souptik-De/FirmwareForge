import React, { useState, useRef, useEffect } from 'react';
import { useApp } from '../AppContext';
import AgentChatMode from './AgentChatMode';
import AgentPlanMode from './AgentPlanMode';
import AgentFastMode from './AgentFastMode';
import type { AgentMode } from '../AppContext';

const MODES: { id: AgentMode; label: string; desc: string; icon: React.ReactNode }[] = [
  {
    id: 'chat',
    label: 'Chat',
    desc: 'Guidance — no code generation',
    icon: (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
        <path d="M20 2H4c-1.1 0-2 .9-2 2v18l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm0 14H5.17L4 17.17V4h16v12z"/>
        <path d="M7 9h10v2H7zm0-3h10v2H7z"/>
      </svg>
    ),
  },
  {
    id: 'planning',
    label: 'Planning',
    desc: 'Plan, then build step-by-step',
    icon: (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
        <path d="M3 13h2v-2H3v2zm0 4h2v-2H3v2zm0-8h2V7H3v2zm4 4h14v-2H7v2zm0 4h14v-2H7v2zM7 7v2h14V7H7z"/>
      </svg>
    ),
  },
  {
    id: 'fast',
    label: 'Fast',
    desc: 'Instant code generation',
    icon: (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
        <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/>
      </svg>
    ),
  },
];

export default function AgentPanel() {
  const { agentMode, setAgentMode } = useApp();
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const activeMode = MODES.find(m => m.id === agentMode) ?? MODES[1];

  // Close dropdown on outside click
  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    if (dropdownOpen) {
      document.addEventListener('mousedown', handleClick);
      return () => document.removeEventListener('mousedown', handleClick);
    }
  }, [dropdownOpen]);

  return (
    <div className="agent-panel">
      {/* Header with mode dropdown */}
      <div className="agent-header">
        <div className="agent-title">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="var(--accent)">
            <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/>
          </svg>
          <span>Agent</span>
        </div>

        <div className="agent-mode-selector" ref={dropdownRef}>
          <button
            className="agent-mode-btn"
            onClick={() => setDropdownOpen(!dropdownOpen)}
            id="agent-mode-selector"
          >
            <span className="agent-mode-icon">{activeMode.icon}</span>
            <span className="agent-mode-label">{activeMode.label}</span>
            <svg
              className={`agent-mode-chevron ${dropdownOpen ? 'open' : ''}`}
              width="10" height="10" viewBox="0 0 24 24" fill="currentColor"
            >
              <path d="M7 10l5 5 5-5z"/>
            </svg>
          </button>

          {dropdownOpen && (
            <div className="agent-mode-dropdown">
              {MODES.map(m => (
                <button
                  key={m.id}
                  className={`agent-mode-option ${agentMode === m.id ? 'active' : ''}`}
                  onClick={() => { setAgentMode(m.id); setDropdownOpen(false); }}
                >
                  <span className="agent-mode-option-icon">{m.icon}</span>
                  <div className="agent-mode-option-info">
                    <span className="agent-mode-option-label">{m.label}</span>
                    <span className="agent-mode-option-desc">{m.desc}</span>
                  </div>
                  {agentMode === m.id && (
                    <svg className="agent-mode-check" width="14" height="14" viewBox="0 0 24 24" fill="var(--accent)">
                      <path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z"/>
                    </svg>
                  )}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Mode content */}
      <div className="agent-content">
        {agentMode === 'chat' && <AgentChatMode />}
        {agentMode === 'planning' && <AgentPlanMode />}
        {agentMode === 'fast' && <AgentFastMode />}
      </div>
    </div>
  );
}
