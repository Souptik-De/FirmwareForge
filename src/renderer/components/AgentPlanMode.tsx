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

function extractCircuitJson(response: string): string | null {
  const match = response.match(/```circuit\n([\s\S]*?)```/);
  if (match) return match[1].trim();
  return null;
}

function parseTodos(text: string): { text: string, done: boolean }[] {
  const lines = text.split('\n');
  return lines
    .filter(l => /^-\s+\[[ xX]\]/.test(l.trim()))
    .map(l => {
      const match = l.trim().match(/^-\s+\[([ xX])\]\s*(.*)/);
      if (match) {
        return { done: match[1].toLowerCase() === 'x', text: match[2].trim() };
      }
      return null;
    })
    .filter((v): v is { text: string, done: boolean } => v !== null);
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
    files, setFiles, activeFileId, setActiveFileId,
    setCircuitJson,
  } = useApp();

  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [buildingIndex, setBuildingIndex] = useState<number | null>(null);
  const [activeInlineTab, setActiveInlineTab] = useState<'plan' | 'todo'>('plan');
  const [executionSuccess, setExecutionSuccess] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => { scrollToBottom(); }, [planMessages, loading]);

  // Parse todos whenever plan changes (using the file content if possible)
  useEffect(() => {
    const planFile = files.find(f => f.id === 'plan:1');
    const planContentToParse = planFile ? planFile.code : plan;
    if (planContentToParse) {
      const parsedSteps = parseTodos(planContentToParse);
      setTodoItems(prev => {
        return parsedSteps.map(step => {
          const existing = prev.find(p => p.text === step.text);
          return { text: step.text, done: step.done || (existing ? existing.done : false) };
        });
      });
      setExecutionSuccess(false);
    }
  }, [plan, files, setTodoItems]);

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
      let response: string;
      const cleanEditorCode = (files.find(f => f.name.endsWith('.ino') || f.name.endsWith('.cpp'))?.code) || editorCode;

      if (!plan) {
        response = await window.electronAPI.aiPlan({
          description: text,
          code: cleanEditorCode,
          board: selectedBoard.name,
        });

        const cleanResponseForChat = "I've drafted an Implementation Plan for you based on the current state of the code. I opened it in a new tab next to your code.\n\nPlease review it. You can edit the plan directly in the editor to add comments or tweak instructions.\n\nWhen you are ready, say `execute` or `implement` here to begin building.";
        const assistantMsg: Message = { role: 'assistant', content: cleanResponseForChat };
        setPlanMessages(prev => [...prev, assistantMsg]);

        const circuitJson = extractCircuitJson(response);
        if (circuitJson) {
          setCircuitJson(circuitJson);
        }

        setPlan(response);

        // Open implementation plan in a new tab
        if (!files.find(f => f.id === 'plan:1')) {
          setFiles(prev => [...prev, { id: 'plan:1', name: 'Implementation Plan.md', code: response }]);
        } else {
          setFiles(prev => prev.map(f => f.id === 'plan:1' ? { ...f, code: response } : f));
        }
        setActiveFileId('plan:1');

      } else {
        // Continue conversation with current plan
        const planFile = files.find(f => f.id === 'plan:1');
        const currentPlanContext = planFile ? planFile.code : plan;

        response = await window.electronAPI.aiChat({
          messages: newMessages.map(m => ({
            role: m.role,
            content: m.role === 'user' && m === userMsg
              ? `[Existing plan context]\n${currentPlanContext.slice(0, 1500)}\n\n[User request]\n${m.content}`
              : m.content,
          })),
          code: cleanEditorCode,
          board: selectedBoard.name,
        });

        const assistantMsg: Message = { 
           role: 'assistant', 
           content: response.includes('- [ ]') 
             ? "I've updated the Implementation Plan. Please review it in the editor tab, then say `execute` when you're ready." 
             : response.replace(/```(?:circuit|cpp|c|arduino)\n([\s\S]*?)```/g, '').trim() 
        };
        setPlanMessages(prev => [...prev, assistantMsg]);

        const circuitJson = extractCircuitJson(response);
        if (circuitJson) {
          setCircuitJson(circuitJson);
        }

        if (response.includes('- [ ]')) {
          setPlan(response);
          setFiles(prev => prev.map(f => f.id === 'plan:1' ? { ...f, code: response } : f));
          setActiveFileId('plan:1');
        } else {
          // Check if user says something to execute the plan
          const lowercaseText = text.toLowerCase();
          if (lowercaseText.includes('go') || lowercaseText.includes('approve') || lowercaseText.includes('execute') || lowercaseText.includes('implement')) {
             setPlanMessages(prev => [...prev, { role: 'assistant', content: 'Starting execution of the plan...' }]);
             handleExecuteAll();
          }
        }
      }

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

  const handleExecuteAll = async () => {
    setIsExecutingPlan(true);
    setExecutionSuccess(false);
    setBuildingIndex(0); // Show loading spinner somewhere
    try {
      const planFile = files.find(f => f.id === 'plan:1');
      const planContextText = planFile ? planFile.code : plan;

      const mainFile = files.find(f => f.name.endsWith('.ino') || f.name.endsWith('.cpp'));
      const activeCode = mainFile ? mainFile.code : editorCode;

      const response = await window.electronAPI.aiBuild({
        step: "Implement the complete plan",
        planContext: planContextText,
        code: activeCode,
        board: selectedBoard.name,
      });

      const code = extractCppCode(response);
      if (code) {
        if (mainFile) {
          setFiles(prev => prev.map(f => f.id === mainFile.id ? { ...f, code } : f));
        } else {
          setEditorCode(code);
        }
        if (mainFile && activeFileId === mainFile.id && editorInstanceRef.current) {
           editorInstanceRef.current.setValue(code);
        } else if (!mainFile && editorInstanceRef.current) {
           editorInstanceRef.current.setValue(code);
        }
        setPlanMessages(prev => [...prev, { role: 'assistant', content: '✅ Execution complete. I have updated your code.' }]);
        setExecutionSuccess(true);
      } else {
        setPlanMessages(prev => [...prev, { role: 'assistant', content: '❌ Failed to extract code from the execution result.' }]);
      }
    } catch (e: any) {
      console.error(`Execution failed: ${e.message}`);
      setPlanMessages(prev => [...prev, { role: 'assistant', content: `❌ Error during execution: ${e.message}` }]);
    }
    setBuildingIndex(null);
    setIsExecutingPlan(false);
  };


  const detectedFiles = useMemo(() => {
    const planFile = files.find(f => f.id === 'plan:1');
    const planContentToParse = planFile ? planFile.code : plan;
    return planContentToParse ? extractFileNames(planContentToParse) : [];
  }, [plan, files]);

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

        {/* Inline Plan panel */}
        {plan && (
          <div className="agent-plan-card fade-in">
            <div className="agent-plan-tabs">
              <button
                className={`agent-plan-tab active`}
              >
                <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M14 2H6c-1.1 0-2 .9-2 2v16c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V8l-6-6zm4 18H6V4h7v5h5v11z"/>
                </svg>
                Plan Active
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
              <div className="agent-plan-body" style={{ padding: '20px', color: 'var(--text-secondary)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '16px' }}>
                  <div style={{ 
                    padding: '8px', 
                    background: 'var(--accent-dim)', 
                    borderRadius: '8px',
                    color: 'var(--accent)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center'
                  }}>
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm-5 14H7v-2h7v2zm3-4H7v-2h10v2zm0-4H7V7h10v2z"/>
                    </svg>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column' }}>
                    <strong style={{ fontSize: '15px', color: 'var(--text-primary)', letterSpacing: '0.3px' }}>Implementation Plan Ready</strong>
                    <span style={{ fontSize: '11px', color: 'var(--accent)', fontWeight: 600, textTransform: 'uppercase' }}>{selectedBoard.name}</span>
                  </div>
                </div>
                <p style={{ fontSize: '13px', lineHeight: '1.6', marginBottom: '12px' }}>The detailed Implementation Plan has been opened as a file tab next to your code.</p>
                
                {executionSuccess ? (
                  <div style={{ 
                    marginTop: '20px', 
                    marginBottom: '10px',
                    padding: '16px', 
                    background: 'rgba(78, 201, 148, 0.1)', 
                    border: '1px solid rgba(78, 201, 148, 0.2)',
                    borderRadius: '8px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '10px',
                    color: 'var(--success)'
                  }}>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z"/>
                    </svg>
                    <span style={{ fontWeight: 600, fontSize: '14px' }}>Plan executed successfully!</span>
                  </div>
                ) : (
                  <>
                    <p style={{ marginTop: '14px', fontSize: '13px', color: 'var(--text-secondary)', marginBottom: '20px', lineHeight: '1.5' }}>
                      You can review and edit the plan in the editor. Once you are happy with the steps, hit <strong>Execute Plan</strong> to start building.
                    </p>
                    <div style={{ display: 'flex', gap: '12px', marginTop: '10px', paddingBottom: '10px' }}>
                      <button
                        className="agent-plan-secondary-btn"
                        style={{ flex: 1, height: '46px' }}
                        onClick={() => setActiveFileId('plan:1')}
                      >
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" style={{ marginRight: '8px' }}>
                          <path d="M14 2H6c-1.1 0-2 .9-2 2v16c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V8l-6-6zm4 18H6V4h7v5h5v11z"/>
                        </svg>
                        View Plan
                      </button>
                      <button
                        className="agent-execute-btn"
                        style={{ flex: 1.4, height: '46px' }}
                        onClick={() => handleExecuteAll()}
                        disabled={isExecutingPlan}
                      >
                        {isExecutingPlan ? (
                          <><span className="spinner" style={{ width: 14, height: 14, marginRight: '8px' }} /> Building...</>
                        ) : (
                          <>
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" style={{ marginRight: '10px' }}>
                              <path d="M8 5v14l11-7z"/>
                            </svg>
                            Execute Plan
                          </>
                        )}
                      </button>
                    </div>
                  </>
                )}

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
