import React, { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { useApp } from '../AppContext';

export default function PlanTab() {
  const { plan, setPlan, editorCode, selectedBoard, messages, setActiveRightTab } = useApp();
  const [description, setDescription] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Prefill description from last user message
  const lastUserMsg = [...messages].reverse().find(m => m.role === 'user');
  const effectiveDesc = description || lastUserMsg?.content || '';

  const handleGenerate = async () => {
    if (!effectiveDesc.trim()) return;
    setLoading(true);
    setError('');
    try {
      const result = await window.electronAPI.aiPlan({
        description: effectiveDesc,
        code: editorCode,
        board: selectedBoard.name,
      });
      setPlan(result);
      setActiveRightTab('todo');   // auto-switch to Todo tab
    } catch (e: any) {
      setError(e.message || 'Failed to generate plan. Check your API key.');
    }
    setLoading(false);
  };

  return (
    <div className="plan-container">
      <div className="plan-controls">
        <label>Project Description</label>
        <textarea
          id="plan-description"
          className="plan-textarea"
          value={description}
          onChange={e => setDescription(e.target.value)}
          placeholder={lastUserMsg?.content ?? 'Describe your project (or use Chat first)…'}
        />
        <button
          id="btn-generate-plan"
          className="generate-btn"
          onClick={handleGenerate}
          disabled={loading || !effectiveDesc.trim()}
        >
          {loading ? (
            <><span className="spinner" />Generating Plan…</>
          ) : (
            <>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
                <path d="M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm-7 3c1.93 0 3.5 1.57 3.5 3.5S13.93 13 12 13s-3.5-1.57-3.5-3.5S10.07 6 12 6zm7 13H5v-.23c0-.62.28-1.2.76-1.58C7.47 15.82 9.64 15 12 15s4.53.82 6.24 2.19c.48.38.76.97.76 1.58V19z"/>
              </svg>
              Generate Plan
            </>
          )}
        </button>
        {error && (
          <div style={{ fontSize: 12, color: 'var(--error)', padding: '4px 2px' }}>
            ❌ {error}
          </div>
        )}
      </div>

      <div className="plan-output">
        {!plan && !loading && (
          <div className="plan-output-empty">
            <svg width="36" height="36" viewBox="0 0 24 24" fill="var(--accent)" opacity="0.4">
              <path d="M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2z"/>
            </svg>
            <p style={{ fontSize: 12, color: 'var(--text-muted)', maxWidth: 220 }}>
              Describe your project above and click <strong style={{ color: 'var(--accent)' }}>Generate Plan</strong> to get a step-by-step implementation plan.
            </p>
          </div>
        )}
        {plan && (
          <div className="plan-md fade-in">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>{plan}</ReactMarkdown>
          </div>
        )}
      </div>
    </div>
  );
}
