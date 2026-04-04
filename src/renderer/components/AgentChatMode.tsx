import React, { useState, useRef, useEffect, useCallback } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { useApp } from '../AppContext';
import type { Message } from '../types.d';

export default function AgentChatMode() {
  const { chatMessages, setChatMessages, editorCode, selectedBoard,
          suggestedLibraries, setSuggestedLibraries, setShowLibraryManager,
          setActiveBottomTab, appendOutput } = useApp();
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [installingLib, setInstallingLib] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => { scrollToBottom(); }, [chatMessages, loading]);

  const handleSend = useCallback(async () => {
    const text = input.trim();
    if (!text || loading) return;

    const userMsg: Message = { role: 'user', content: text };
    const newMessages = [...chatMessages, userMsg];
    setChatMessages(newMessages);
    setInput('');
    setLoading(true);

    try {
      const response = await window.electronAPI.aiChatGuide({
        messages: newMessages,
        code: editorCode,
        board: selectedBoard.name,
      });

      const assistantMsg: Message = { role: 'assistant', content: response };
      setChatMessages(prev => [...prev, assistantMsg]);
    } catch (e: any) {
      const errMsg: Message = {
        role: 'assistant',
        content: `❌ **Error:** ${e.message}\n\nMake sure your GEMINI_API_KEY is set in the .env file.`,
      };
      setChatMessages(prev => [...prev, errMsg]);
    }
    setLoading(false);
  }, [input, loading, chatMessages, editorCode, selectedBoard, setChatMessages]);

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

  const handleInstallLib = async (libName: string) => {
    setInstallingLib(libName);
    setActiveBottomTab('output');
    try {
      const result = await window.electronAPI.installLib({ library: libName });
      if (result.success) {
        setSuggestedLibraries(prev => prev.filter(l => l !== libName));
      }
    } catch (e: any) {
      appendOutput(`\n❌ Error: ${e.message}\n`);
    }
    setInstallingLib(null);
  };

  const dismissSuggestions = () => setSuggestedLibraries([]);

  return (
    <div className="chat-container">
      {/* Library install recommendation banner */}
      {suggestedLibraries.length > 0 && (
        <div className="lib-suggest-banner fade-in">
          <div className="lib-suggest-header">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="var(--warning)">
              <path d="M1 21h22L12 2 1 21zm12-3h-2v-2h2v2zm0-4h-2v-4h2v4z"/>
            </svg>
            <span>Libraries detected in generated code</span>
            <button className="lib-suggest-dismiss" onClick={dismissSuggestions}>✕</button>
          </div>
          <div className="lib-suggest-list">
            {suggestedLibraries.map(lib => (
              <div key={lib} className="lib-suggest-chip">
                <code>{lib}</code>
                <button
                  className="lib-suggest-install-btn"
                  disabled={installingLib === lib}
                  onClick={() => handleInstallLib(lib)}
                >
                  {installingLib === lib
                    ? <><span className="spinner" style={{ width: 10, height: 10 }} /> Installing…</>
                    : '📦 Install'}
                </button>
              </div>
            ))}
          </div>
          <button
            className="lib-suggest-search-btn"
            onClick={() => setShowLibraryManager(true)}
          >
            Open Library Manager →
          </button>
        </div>
      )}

      <div className="chat-messages">
        {chatMessages.length === 0 && !loading && (
          <div className="chat-empty fade-in">
            <div className="chat-empty-icon">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor">
                <path d="M20 2H4c-1.1 0-2 .9-2 2v18l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2z"/>
              </svg>
            </div>
            <h3>Chat Mode</h3>
            <p>I'll guide you through building your project on <strong>{selectedBoard.name}</strong> — explaining concepts, wiring, and logic step-by-step.</p>
            <div className="chat-mode-badge">
              <svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor">
                <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-6h2v6zm0-8h-2V7h2v2z"/>
              </svg>
              Guidance only — I won't write code for you
            </div>
            <div style={{ marginTop: 8, fontSize: 11, color: 'var(--text-muted)', lineHeight: 1.8 }}>
              <div>💡 "How do I connect a servo to an ESP32?"</div>
              <div>💡 "Explain PID control for motor regulation"</div>
              <div>💡 "What sensor should I use for distance?"</div>
            </div>
          </div>
        )}

        {chatMessages.map((msg, i) => (
          <div key={i} className={`message-row ${msg.role} fade-in`}>
            <div className="message-label">
              {msg.role === 'user' ? 'You' : '💬 Guide'}
            </div>
            <div className={`message-bubble ${msg.role}`}>
              {msg.role === 'assistant' ? (
                <ReactMarkdown remarkPlugins={[remarkGfm]}>
                  {msg.content}
                </ReactMarkdown>
              ) : (
                msg.content
              )}
            </div>
          </div>
        ))}

        {loading && (
          <div className="message-row assistant fade-in">
            <div className="message-label">💬 Guide</div>
            <div className="typing-indicator">
              <div className="typing-dot" />
              <div className="typing-dot" />
              <div className="typing-dot" />
            </div>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      <div className="chat-input-area">
        <div className="chat-context-badge">
          <svg width="11" height="11" viewBox="0 0 24 24" fill="var(--accent)">
            <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/>
          </svg>
          Board: <span>{selectedBoard.name}</span>
          &nbsp;· Code: <span>{editorCode.split('\n').length} lines</span>
        </div>
        <div className="chat-input-row">
          <textarea
            ref={textareaRef}
            id="chat-input"
            className="chat-textarea"
            value={input}
            onChange={adjustTextarea}
            onKeyDown={handleKeyDown}
            placeholder="Ask about hardware, wiring, concepts… (Enter to send)"
            rows={1}
            disabled={loading}
          />
          <button
            id="chat-send"
            className="send-btn"
            onClick={handleSend}
            disabled={loading || !input.trim()}
            title="Send (Enter)"
          >
            {loading ? <span className="spinner" /> : (
              <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                <path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z"/>
              </svg>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
