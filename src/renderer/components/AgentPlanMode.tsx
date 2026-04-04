import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { useApp } from '../AppContext';
import type { Message } from '../types.d';
import type { TodoItem } from '../AppContext';

function extractCppCode(response: string): string | null {
  const match = response.match(/```cpp\n([\s\S]*?)```/);
  if (match) return match[1].trim();
  const match2 = response.match(/```c\n([\s\S]*?)```/);
  if (match2) return match2[1].trim();
  return null;
}

function parseTodos(text: string): string[] {
  const lines = text.split('\n');
  return lines
    .filter(l => /^-\s+\[\s\]/.test(l.trim()))
    .map(l => l.replace(/^-\s+\[\s\]\s*/, '').trim())
    .filter(Boolean);
}

function extractFileNames(text: string): string[] {
  const fileRegex = /(?:file|create|modify|update|edit)[\s:]+[`"']?(\w+\.\w{1,5})[`"']?/gi;
  const matches: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = fileRegex.exec(text)) !== null) {
    if (!matches.includes(m[1])) matches.push(m[1]);
  }
  // Also detect cpp blocks with filenames
  const cppFileRegex = /```(?:cpp|c)\s*\/\/\s*(\w+\.\w{1,5})/gi;
  while ((m = cppFileRegex.exec(text)) !== null) {
    if (!matches.includes(m[1])) matches.push(m[1]);
  }
  return matches;
}

export default function AgentPlanMode() {
  const {
    planMessages, setPlanMessages, plan, setPlan,
    todoItems, setTodoItems, isExecutingPlan, setIsExecutingPlan,
    editorCode, selectedBoard, editorInstanceRef, setEditorCode,
    suggestedLibraries, setSuggestedLibraries,
  } = useApp();

  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [buildingIndex, setBuildingIndex] = useState<number | null>(null);
  const [activeInlineTab, setActiveInlineTab] = useState<'plan' | 'todo'>('plan');
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => { scrollToBottom(); }, [planMessages, loading]);

  // Parse todos whenever plan changes
  useEffect(() => {
    if (plan) {
      const steps = parseTodos(plan);
      setTodoItems(steps.map(text => ({ text, done: false })));
    }
  }, [plan, setTodoItems]);

  const doneCount = todoItems.filter(i => i.done).length;
  const progress = todoItems.length ? (doneCount / todoItems.length) * 100 : 0;

  const handleSend = useCallback(async () => {
    const text = input.trim();
    if (!text || loading) return;

    const userMsg: Message = { role: 'user', content: text };
    const newMessages = [...planMessages, userMsg];
    setPlanMessages(newMessages);
    setInput('');
    setLoading(true);

    try {
      // If no plan yet, generate one. Otherwise, continue conversation.
      let response: string;
      if (!plan) {
        response = await window.electronAPI.aiPlan({
          description: text,
          code: editorCode,
          board: selectedBoard.name,
        });
        setPlan(response);
      } else {
        // Continue conversation with context of existing plan
        response = await window.electronAPI.aiChat({
          messages: newMessages.map(m => ({
            role: m.role,
            content: m.role === 'user' && m === userMsg
              ? `[Existing plan context]\n${plan.slice(0, 1500)}\n\n[User request]\n${m.content}`
              : m.content,
          })),
          code: editorCode,
          board: selectedBoard.name,
        });

        // If the response contains updated plan steps, update the plan
        if (response.includes('- [ ]')) {
          setPlan(response);
        }
      }

      const assistantMsg: Message = { role: 'assistant', content: response };
      setPlanMessages(prev => [...prev, assistantMsg]);

      // Scan for #include statements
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
      setPlanMessages(prev => [...prev, errMsg]);
    }
    setLoading(false);
  }, [input, loading, planMessages, plan, editorCode, selectedBoard, setPlanMessages, setPlan, setSuggestedLibraries]);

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

  const toggleDone = (idx: number) => {
    setTodoItems(prev => prev.map((item, i) =>
      i === idx ? { ...item, done: !item.done } : item
    ));
  };

  const handleBuildStep = async (idx: number) => {
    setBuildingIndex(idx);
    try {
      const response = await window.electronAPI.aiBuild({
        step: todoItems[idx].text,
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
        setTodoItems(prev => prev.map((item, i) =>
          i === idx ? { ...item, done: true } : item
        ));
      }
    } catch (e: any) {
      console.error(`Step ${idx + 1}: ${e.message}`);
    }
    setBuildingIndex(null);
  };

  const handleExecuteAll = async () => {
    setIsExecutingPlan(true);
    for (let i = 0; i < todoItems.length; i++) {
      if (todoItems[i].done) continue;
      await handleBuildStep(i);
      // Small delay between steps
      await new Promise(r => setTimeout(r, 500));
    }
    setIsExecutingPlan(false);
  };

  const detectedFiles = useMemo(() => {
    return plan ? extractFileNames(plan) : [];
  }, [plan]);

  return (
    <div className="chat-container">
      <div className="chat-messages">
        {planMessages.length === 0 && !loading && (
          <div className="chat-empty fade-in">
            <div className="chat-empty-icon" style={{ background: 'rgba(0, 151, 157, 0.12)' }}>
              <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor">
                <path d="M3 13h2v-2H3v2zm0 4h2v-2H3v2zm0-8h2V7H3v2zm4 4h14v-2H7v2zm0 4h14v-2H7v2zM7 7v2h14V7H7z"/>
              </svg>
            </div>
            <h3>Planning Mode</h3>
            <p>Describe your project and I'll create a step-by-step build plan for <strong>{selectedBoard.name}</strong>.</p>
            <div style={{ marginTop: 8, fontSize: 11, color: 'var(--text-muted)', lineHeight: 1.8 }}>
              <div>📋 "Build an IoT weather station with MQTT"</div>
              <div>📋 "Robot arm with 3 servos and joystick control"</div>
              <div>📋 "Smart plant watering system with soil sensor"</div>
            </div>
          </div>
        )}

        {planMessages.map((msg, i) => (
          <div key={i} className={`message-row ${msg.role} fade-in`}>
            <div className="message-label">
              {msg.role === 'user' ? 'You' : '📋 Planner'}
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
            <div className="message-label">📋 Planner</div>
            <div className="typing-indicator">
              <div className="typing-dot" />
              <div className="typing-dot" />
              <div className="typing-dot" />
            </div>
          </div>
        )}

        {/* Inline Plan / Todo panel */}
        {plan && todoItems.length > 0 && (
          <div className="agent-plan-card fade-in">
            <div className="agent-plan-tabs">
              <button
                className={`agent-plan-tab ${activeInlineTab === 'plan' ? 'active' : ''}`}
                onClick={() => setActiveInlineTab('plan')}
              >
                <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M14 2H6c-1.1 0-2 .9-2 2v16c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V8l-6-6zm4 18H6V4h7v5h5v11z"/>
                </svg>
                Plan
              </button>
              <button
                className={`agent-plan-tab ${activeInlineTab === 'todo' ? 'active' : ''}`}
                onClick={() => setActiveInlineTab('todo')}
              >
                <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm-9 14l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z"/>
                </svg>
                To Do ({doneCount}/{todoItems.length})
              </button>

              {/* File tabs */}
              {detectedFiles.length > 0 && (
                <>
                  <div className="agent-plan-tab-sep" />
                  {detectedFiles.map(f => (
                    <span key={f} className="agent-plan-file-chip">
                      <svg width="10" height="10" viewBox="0 0 24 24" fill="var(--accent)">
                        <path d="M14 2H6c-1.1 0-2 .9-2 2v16c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V8l-6-6z"/>
                      </svg>
                      {f}
                    </span>
                  ))}
                </>
              )}
            </div>

            {activeInlineTab === 'plan' && (
              <div className="agent-plan-body">
                <div className="plan-md">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>{plan}</ReactMarkdown>
                </div>
              </div>
            )}

            {activeInlineTab === 'todo' && (
              <div className="agent-plan-body">
                <div className="agent-todo-header">
                  <div className="todo-progress-bar">
                    <div className="todo-progress-fill" style={{ width: `${progress}%` }} />
                  </div>
                  <button
                    className="agent-go-btn"
                    onClick={handleExecuteAll}
                    disabled={isExecutingPlan || buildingIndex !== null || todoItems.every(i => i.done)}
                  >
                    {isExecutingPlan ? (
                      <><span className="spinner" style={{ width: 12, height: 12 }} /> Building...</>
                    ) : todoItems.every(i => i.done) ? (
                      '✅ Complete'
                    ) : (
                      <>
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
                          <path d="M8 5v14l11-7z"/>
                        </svg>
                        Go — Build All Steps
                      </>
                    )}
                  </button>
                </div>

                <div className="agent-todo-list">
                  {todoItems.map((item, idx) => (
                    <div
                      key={idx}
                      className={`todo-item fade-in ${item.done ? 'done' : ''} ${buildingIndex === idx ? 'building' : ''}`}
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
                      >
                        {idx + 1}. {item.text}
                      </span>
                      <button
                        className={`build-btn ${buildingIndex === idx ? 'loading' : ''}`}
                        onClick={() => handleBuildStep(idx)}
                        disabled={buildingIndex !== null || isExecutingPlan}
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
            )}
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
          {plan && <>&nbsp;· <span style={{ color: 'var(--success)' }}>Plan active</span></>}
        </div>
        <div className="chat-input-row">
          <textarea
            ref={textareaRef}
            id="plan-input"
            className="chat-textarea"
            value={input}
            onChange={adjustTextarea}
            onKeyDown={handleKeyDown}
            placeholder={plan
              ? "Modify the plan or add instructions… (Enter to send)"
              : "Describe your project to generate a plan… (Enter to send)"}
            rows={1}
            disabled={loading || isExecutingPlan}
          />
          <button
            id="plan-send"
            className="send-btn"
            onClick={handleSend}
            disabled={loading || !input.trim() || isExecutingPlan}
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
