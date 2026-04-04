import React, { useState, useRef, useEffect, useCallback } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { useApp } from '../AppContext';
import type { Message } from '../types.d';

const SendIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
    <path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z"/>
  </svg>
);

export default function ChatTab() {
  const { messages, setMessages, editorCode, selectedBoard, setActiveRightTab, setPlan,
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

  useEffect(() => { scrollToBottom(); }, [messages, loading]);

  const handleSend = useCallback(async () => {
    const text = input.trim();
    if (!text || loading) return;

    const userMsg: Message = { role: 'user', content: text };
    const newMessages = [...messages, userMsg];
    setMessages(newMessages);
    setInput('');
    setLoading(true);

    try {
      const response = await window.electronAPI.aiChat({
        messages: newMessages,
        code: editorCode,
        board: selectedBoard.name,
      });

      const assistantMsg: Message = { role: 'assistant', content: response };
      setMessages(prev => [...prev, assistantMsg]);

      // Auto-detect if response contains a plan, offer to push to Plan tab
      if (response.includes('- [ ]')) {
        setPlan(response);
      }

      // Scan for #include statements and suggest library installs
      const BUILTIN_LIBS = new Set([
        'Arduino.h', 'Wire.h', 'SPI.h', 'EEPROM.h', 'SoftwareSerial.h',
        'Servo.h', 'LiquidCrystal.h', 'SD.h', 'Ethernet.h', 'WiFi.h',
        'HID.h', 'Keyboard.h', 'Mouse.h', 'USBHost.h',
        'string.h', 'stdlib.h', 'stdio.h', 'math.h', 'stdint.h',
        'avr/io.h', 'avr/interrupt.h', 'avr/pgmspace.h',
      ]);
      const includeRegex = /#include\s*[<"]([^>"]+)[>"]/g;
      const foundLibs: string[] = [];
      let match: RegExpExecArray | null;
      while ((match = includeRegex.exec(response)) !== null) {
        const header = match[1];
        if (!BUILTIN_LIBS.has(header)) {
          // Use the library name (before .h) as the install candidate
          const libName = header.replace(/\.h$/, '').replace(/\//g, '_');
          if (libName && !foundLibs.includes(libName)) {
            foundLibs.push(libName);
          }
        }
      }
      if (foundLibs.length > 0) {
        setSuggestedLibraries(foundLibs);
      }
    } catch (e: any) {
      const errMsg: Message = {
        role: 'assistant',
        content: `❌ **Error:** ${e.message}\n\nMake sure your GEMINI_API_KEY is set in the .env file.`,
      };
      setMessages(prev => [...prev, errMsg]);
    }
    setLoading(false);
  }, [input, loading, messages, editorCode, selectedBoard, setMessages, setPlan]);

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

  const goToPlan = () => setActiveRightTab('plan');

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
        {messages.length === 0 && !loading && (
          <div className="chat-empty fade-in">
            <div className="chat-empty-icon">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor">
                <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/>
              </svg>
            </div>
            <h3>FirmwareForge AI</h3>
            <p>Describe your hardware project. I'll help you plan, wire, and code it for {selectedBoard.name}.</p>
            <div style={{ marginTop: 8, fontSize: 11, color: 'var(--text-muted)', lineHeight: 1.8 }}>
              <div>💡 "Control a servo with an ultrasonic sensor"</div>
              <div>💡 "Read DHT22 temperature and send via MQTT"</div>
              <div>💡 "PID motor control with encoder feedback"</div>
            </div>
          </div>
        )}

        {messages.map((msg, i) => (
          <div key={i} className={`message-row ${msg.role} fade-in`}>
            <div className="message-label">
              {msg.role === 'user' ? 'You' : '⚡ FirmwareForge AI'}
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
            {msg.role === 'assistant' && msg.content.includes('- [ ]') && (
              <button
                onClick={goToPlan}
                style={{
                  marginTop: 4,
                  fontSize: 11,
                  color: 'var(--accent)',
                  background: 'var(--accent-dim)',
                  border: '1px solid var(--accent)',
                  borderRadius: 'var(--radius-sm)',
                  padding: '3px 10px',
                  cursor: 'pointer',
                  fontFamily: 'var(--font-ui)',
                }}
              >
                📋 View in Plan tab →
              </button>
            )}
          </div>
        ))}

        {loading && (
          <div className="message-row assistant fade-in">
            <div className="message-label">⚡ FirmwareForge AI</div>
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
            placeholder="Describe your hardware project… (Enter to send, Shift+Enter for newline)"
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
            {loading ? <span className="spinner" /> : <SendIcon />}
          </button>
        </div>
      </div>
    </div>
  );
}
