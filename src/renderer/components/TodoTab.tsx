import React, { useState, useMemo } from 'react';
import { useApp } from '../AppContext';

interface TodoItem {
  text: string;
  done: boolean;
}

function extractCppCode(response: string): string | null {
  const match = response.match(/```cpp\n([\s\S]*?)```/);
  if (match) return match[1].trim();
  const match2 = response.match(/```c\n([\s\S]*?)```/);
  if (match2) return match2[1].trim();
  return null;
}

function parseTodos(plan: string): string[] {
  const lines = plan.split('\n');
  return lines
    .filter(l => /^-\s+\[\s\]/.test(l.trim()))
    .map(l => l.replace(/^-\s+\[\s\]\s*/, '').trim())
    .filter(Boolean);
}

export default function TodoTab() {
  const { plan, editorCode, selectedBoard, editorInstanceRef, setEditorCode, setActiveRightTab } = useApp();
  const [items, setItems] = useState<TodoItem[]>([]);
  const [buildingIndex, setBuildingIndex] = useState<number | null>(null);
  const [buildError, setBuildError] = useState<string>('');

  const parsedSteps = useMemo(() => parseTodos(plan), [plan]);

  // Sync items when plan changes
  useMemo(() => {
    setItems(parsedSteps.map(text => ({ text, done: false })));
  }, [plan]);

  const doneCount = items.filter(i => i.done).length;
  const progress = items.length ? (doneCount / items.length) * 100 : 0;

  const toggleDone = (idx: number) => {
    setItems(prev => prev.map((item, i) =>
      i === idx ? { ...item, done: !item.done } : item
    ));
  };

  const handleBuild = async (idx: number) => {
    setBuildingIndex(idx);
    setBuildError('');
    try {
      const response = await window.electronAPI.aiBuild({
        step: items[idx].text,
        planContext: plan,
        code: editorCode,
        board: selectedBoard.name,
      });

      const code = extractCppCode(response);
      if (code) {
        if (editorInstanceRef.current) {
          editorInstanceRef.current.setValue(code);
        }
        setEditorCode(code);
        setItems(prev => prev.map((item, i) =>
          i === idx ? { ...item, done: true } : item
        ));
      } else {
        setBuildError(`Step ${idx + 1}: AI returned no code block. Try again.`);
      }
    } catch (e: any) {
      setBuildError(`Step ${idx + 1}: ${e.message}`);
    }
    setBuildingIndex(null);
  };

  if (!plan) {
    return (
      <div className="todo-container">
        <div className="todo-empty">
          <svg width="40" height="40" viewBox="0 0 24 24" fill="var(--accent)" opacity="0.35">
            <path d="M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm-9 14l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z"/>
          </svg>
          <p style={{ fontSize: 12, color: 'var(--text-muted)', maxWidth: 220 }}>
            No plan yet. Go to the <strong
              style={{ color: 'var(--accent)', cursor: 'pointer' }}
              onClick={() => setActiveRightTab('plan')}
            >Plan tab</strong> and generate one first.
          </p>
        </div>
      </div>
    );
  }

  if (parsedSteps.length === 0) {
    return (
      <div className="todo-container">
        <div className="todo-empty">
          <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            No checkboxes found in the plan.<br />
            The AI should format steps as <code style={{ fontFamily: 'var(--font-mono)' }}>- [ ] Step</code>
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="todo-container">
      <div className="todo-header">
        <h3>Implementation Steps ({doneCount}/{items.length} done)</h3>
        <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
          {selectedBoard.name} · Click Build to insert generated code into editor
        </div>
        <div className="todo-progress-bar">
          <div className="todo-progress-fill" style={{ width: `${progress}%` }} />
        </div>
        {buildError && (
          <div style={{ fontSize: 11, color: 'var(--error)', marginTop: 6 }}>
            ❌ {buildError}
          </div>
        )}
      </div>

      <div className="todo-list">
        {items.map((item, idx) => (
          <div
            key={idx}
            className={`todo-item fade-in ${item.done ? 'done' : ''}`}
          >
            <div
              className={`todo-checkbox ${item.done ? 'checked' : ''}`}
              onClick={() => toggleDone(idx)}
              title="Toggle done"
            >
              {item.done && (
                <svg width="10" height="10" viewBox="0 0 24 24" fill="#fff">
                  <path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z"/>
                </svg>
              )}
            </div>
            <span
              className="todo-text"
              onClick={() => toggleDone(idx)}
              title="Toggle done"
            >
              {idx + 1}. {item.text}
            </span>
            <button
              id={`build-step-${idx}`}
              className={`build-btn ${buildingIndex === idx ? 'loading' : ''}`}
              onClick={() => handleBuild(idx)}
              disabled={buildingIndex !== null}
              title="Ask AI to implement this step"
            >
              {buildingIndex === idx ? (
                <span className="spinner accent" style={{ width: 11, height: 11 }} />
              ) : '⚡ Build'}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
