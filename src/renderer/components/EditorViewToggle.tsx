import React from 'react';
import { useApp } from '../AppContext';

export default function EditorViewToggle() {
  const { editorViewMode, setEditorViewMode, circuitJson } = useApp();

  const hasCircuit = !!circuitJson;

  return (
    <div className="editor-view-toggle">
      <button
        className={`editor-view-toggle-btn ${editorViewMode === 'code' ? 'active' : ''}`}
        onClick={() => setEditorViewMode('code')}
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
          <path d="M9.4 16.6L4.8 12l4.6-4.6L8 6l-6 6 6 6 1.4-1.4zm5.2 0l4.6-4.6-4.6-4.6L16 6l6 6-6 6-1.4-1.4z"/>
        </svg>
        Code
      </button>
      <button
        className={`editor-view-toggle-btn ${editorViewMode === 'simulate' ? 'active' : ''}`}
        onClick={() => {
          if (hasCircuit) setEditorViewMode('simulate');
        }}
        disabled={!hasCircuit}
        title={hasCircuit ? 'Switch to simulation view' : 'No circuit diagram provided by AI yet'}
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
          <path d="M8 5v14l11-7z"/>
        </svg>
        Simulate
      </button>
    </div>
  );
}
