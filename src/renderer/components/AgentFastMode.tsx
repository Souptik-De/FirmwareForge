import React, { useState, useRef, useEffect, useCallback } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { diffLines } from 'diff';
import { useApp } from '../AppContext';
import type { Message } from '../types.d';

function extractCppCode(response: string): string | null {
  const match = response.match(/```cpp\n([\s\S]*?)```/);
  if (match) return match[1].trim();
  const match2 = response.match(/```c\n([\s\S]*?)```/);
  if (match2) return match2[1].trim();
  return null;
}

function extractCircuitJson(response: string): string | null {
  const match = response.match(/```circuit\n([\s\S]*?)```/);
  if (match) return match[1].trim();
  return null;
}

export default function AgentFastMode() {
  const { fastMessages, setFastMessages, editorCode, selectedBoard,
          editorInstanceRef, setEditorCode, setCircuitJson } = useApp();
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  const handleAcceptCode = (index: number, code: string) => {
    if (editorInstanceRef.current) {
      editorInstanceRef.current.setValue(code);
    }
    setEditorCode(code);

    setFastMessages(prev => prev.map((msg, i) =>
      i === index ? { ...msg, diffState: 'accepted' } : msg
    ));
    setFastMessages(prev => [...prev, { role: 'assistant', content: '✅ Code applied to editor successfully.' }]);
  };

  const handleRejectCode = (index: number) => {
    setFastMessages(prev => prev.map((msg, i) =>
      i === index ? { ...msg, diffState: 'rejected' } : msg
    ));
    setFastMessages(prev => [...prev, { role: 'assistant', content: '❌ Proposed code rejected. Editor was not changed.' }]);
  };

  useEffect(() => { scrollToBottom(); }, [fastMessages, loading]);

  const handleSend = useCallback(async () => {
    const text = input.trim();
    if (!text || loading) return;

    const userMsg: Message = { role: 'user', content: text };
    setFastMessages(prev => [...prev, userMsg]);
    setInput('');
    setLoading(true);

    try {
      const response = await window.electronAPI.aiFastBuild({
        request: text,
        code: editorCode,
        board: selectedBoard.name,
      });

      const code = extractCppCode(response);
      const circuitJson = extractCircuitJson(response);
      if (circuitJson) {
        setCircuitJson(circuitJson);
      }

      if (code) {
        // Strip the main generated code blocks from the conversational response
        const cleanResponse = response.replace(/```(?:circuit|cpp|c|arduino)\n([\s\S]*?)```/g, '').trim();

        const successMsg: Message = {
          role: 'assistant',
          content: `✅ **Code generated.** Review the changes below to Accept or Reject.\n\n${cleanResponse}`,
          proposedCode: code,
          diffState: 'pending',
        };
        setFastMessages(prev => [...prev, successMsg]);
      } else {
        const assistantMsg: Message = { role: 'assistant', content: response };
        setFastMessages(prev => [...prev, assistantMsg]);
      }
    } catch (e: any) {
      const errMsg: Message = {
        role: 'assistant',
        content: `❌ **Error:** ${e.message}\n\nMake sure your GEMINI_API_KEY is set in the .env file.`,
      };
      setFastMessages(prev => [...prev, errMsg]);
    }
    setLoading(false);
  }, [input, loading, editorCode, selectedBoard, setFastMessages, editorInstanceRef, setEditorCode]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const adjustTextarea = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setInput(e.target.value);
    const ta = e.target;
    ta.style.height = 'auto';
    ta.style.height = Math.min(ta.scrollHeight, 120) + 'px';
  };

  return (
    <div className="chat-container">
      <div className="chat-messages">
        {fastMessages.length === 0 && !loading && (
          <div className="chat-empty fade-in">
            <div className="chat-empty-icon" style={{ background: 'rgba(244, 71, 71, 0.1)', color: '#f44747' }}>
              <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor">
                <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/>
              </svg>
            </div>
            <h3>Fast Mode</h3>
            <p>Describe what you want and I'll generate code immediately for <strong>{selectedBoard.name}</strong>.</p>
            <div className="chat-mode-badge" style={{ background: 'rgba(244, 71, 71, 0.08)', borderColor: 'rgba(244, 71, 71, 0.2)', color: '#f44747' }}>
              <svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor">
                <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/>
              </svg>
              Instant code — no planning step
            </div>
            <div style={{ marginTop: 8, fontSize: 11, color: 'var(--text-muted)', lineHeight: 1.8 }}>
              <div>⚡ "Blink an LED on pin 13"</div>
              <div>⚡ "Read DHT22 sensor and print to Serial"</div>
              <div>⚡ "WiFi web server that controls 3 relays"</div>
            </div>
          </div>
        )}

        {fastMessages.map((msg, i) => (
          <div key={i} className={`message-row ${msg.role} fade-in`}>
            <div className="message-label">
              {msg.role === 'user' ? 'You' : '⚡ Fast Build'}
            </div>
            <div className={`message-bubble ${msg.role}`}>
              {msg.role === 'assistant' ? (
                <ReactMarkdown remarkPlugins={[remarkGfm]}>
                  {msg.content}
                </ReactMarkdown>
              ) : (
                msg.content
              )}
              {msg.proposedCode && (
                <div className="diff-viewer" style={{ marginTop: 12 }}>
                  <div className="diff-content" style={{ fontFamily: 'monospace', fontSize: 12, padding: 8, background: '#0d1117', border: '1px solid var(--border)', borderRadius: 4, overflowX: 'auto', maxHeight: 300, whiteSpace: 'pre-wrap', wordBreak: 'break-all' }}>
                    {diffLines(editorCode, msg.proposedCode).map((part, idx) => {
                      const lines = part.value.split('\n');
                      if (lines[lines.length - 1] === '') lines.pop(); // remove trailing empty line from split
                      
                      return lines.map((line, lIdx) => (
                        <div key={`${idx}-${lIdx}`} className={part.added ? 'diff-added' : part.removed ? 'diff-removed' : 'diff-neutral'} style={{ padding: '0 4px', minHeight: 18 }}>
                          {part.added ? '+' : part.removed ? '-' : ' '} {line}
                        </div>
                      ));
                    })}
                  </div>
                  {msg.diffState === 'pending' && (
                    <div style={{ marginTop: 12, display: 'flex', gap: 8 }}>
                      <button onClick={() => handleAcceptCode(i, msg.proposedCode!)} style={{ padding: '6px 12px', background: 'var(--success)', color: '#fff', border: 'none', borderRadius: 4, cursor: 'pointer', fontFamily: 'inherit', fontWeight: 600 }}>Accept Changes</button>
                      <button onClick={() => handleRejectCode(i)} style={{ padding: '6px 12px', background: 'var(--error)', color: '#fff', border: 'none', borderRadius: 4, cursor: 'pointer', fontFamily: 'inherit', fontWeight: 600 }}>Reject</button>
                    </div>
                  )}
                  {msg.diffState === 'accepted' && <div style={{ marginTop: 8, color: 'var(--success)', fontSize: 12, fontWeight: 600 }}>✔️ Accepted</div>}
                  {msg.diffState === 'rejected' && <div style={{ marginTop: 8, color: 'var(--error)', fontSize: 12, fontWeight: 600 }}>❌ Rejected</div>}
                </div>
              )}
            </div>
          </div>
        ))}

        {loading && (
          <div className="message-row assistant fade-in">
            <div className="message-label">⚡ Fast Build</div>
            <div className="typing-indicator">
              <div className="typing-dot" style={{ background: '#f44747' }} />
              <div className="typing-dot" style={{ background: '#f44747' }} />
              <div className="typing-dot" style={{ background: '#f44747' }} />
            </div>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      <div className="chat-input-area">
        <div className="chat-context-badge">
          <svg width="11" height="11" viewBox="0 0 24 24" fill="#f44747">
            <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/>
          </svg>
          Board: <span>{selectedBoard.name}</span>
          &nbsp;· Code: <span>{editorCode.split('\n').length} lines</span>
        </div>
        <div className="chat-input-row">
          <textarea
            ref={textareaRef}
            id="fast-input"
            className="chat-textarea"
            value={input}
            onChange={adjustTextarea}
            onKeyDown={handleKeyDown}
            placeholder="Describe what to build… (Enter to generate code)"
            rows={1}
            disabled={loading}
          />
          <button
            id="fast-send"
            className="send-btn fast-send"
            onClick={handleSend}
            disabled={loading || !input.trim()}
            title="Generate Code (Enter)"
          >
            {loading ? <span className="spinner" /> : (
              <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/>
              </svg>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
