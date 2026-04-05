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
      // Only reset todos if count changes or text changes significantly, to avoid losing 'done' state
      setTodoItems(prev => {
        const newTodos = parsedSteps.map(step => {
          const existing = prev.find(p => p.text === step.text);
          // If the markdown explicitly has [x], honor it. Otherwise use state if it was done via UI.
          return { text: step.text, done: step.done || (existing ? existing.done : false) };
        });
        return newTodos;
      });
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
             setPlanMessages(prev => [...prev, { role: 'assistant', content: 'Generating actionable To-Do list from your approved plan...' }]);
             
             const todosResponse = await window.electronAPI.aiGenerateTodos({
                planContext: currentPlanContext,
                board: selectedBoard.name
             });
             
             const updatedPlan = currentPlanContext + '\n\n## Action Items\n' + todosResponse;
             setPlan(updatedPlan);
             setFiles(prev => prev.map(f => f.id === 'plan:1' ? { ...f, code: updatedPlan } : f));
             
             const parsedSteps = parseTodos(updatedPlan);
             const newTodoItems = parsedSteps.map(step => ({ text: step.text, done: step.done }));
             setTodoItems(newTodoItems);
             
             if (newTodoItems.length > 0) {
               setPlanMessages(prev => [...prev, { role: 'assistant', content: 'Starting execution of the tasks...' }]);
               handleExecuteAll(newTodoItems);
             } else {
               setPlanMessages(prev => [...prev, { role: 'assistant', content: 'Failed to generate To-Do items from the plan.' }]);
             }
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

  const handleBuildStep = async (idx: number, currentList?: Array<{text: string, done: boolean}>) => {
    setBuildingIndex(idx);
    const listToUpdate = currentList || [...todoItems];
    try {
      const planFile = files.find(f => f.id === 'plan:1');
      const planContextText = planFile ? planFile.code : plan;

      const mainFile = files.find(f => f.name.endsWith('.ino') || f.name.endsWith('.cpp'));
      const activeCode = mainFile ? mainFile.code : editorCode;

      const response = await window.electronAPI.aiBuild({
        step: listToUpdate[idx].text,
        planContext: planContextText,
        code: activeCode,
        board: selectedBoard.name,
      });

      const code = extractCppCode(response);
      if (code && mainFile) {
        // Update main file instead of just whatever is active
        setFiles(prev => prev.map(f => f.id === mainFile.id ? { ...f, code } : f));
        if (activeFileId === mainFile.id && editorInstanceRef.current) {
           editorInstanceRef.current.setValue(code);
        }
        listToUpdate[idx] = { ...listToUpdate[idx], done: true };
        setTodoItems([...listToUpdate]);
      }
    } catch (e: any) {
      console.error(`Step ${idx + 1}: ${e.message}`);
    }
    setBuildingIndex(null);
  };

  const handleExecuteAll = async (itemsToExecute?: Array<{text: string, done: boolean}>) => {
    setIsExecutingPlan(true);
    const activeList = itemsToExecute ? [...itemsToExecute] : [...todoItems];
    for (let i = 0; i < activeList.length; i++) {
      if (activeList[i].done) continue;
      await handleBuildStep(i, activeList);
      // Small delay between steps
      await new Promise(r => setTimeout(r, 500));
    }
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
              <div className="agent-plan-body" style={{ padding: '16px', color: 'var(--text-secondary)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px' }}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm-5 14H7v-2h7v2zm3-4H7v-2h10v2zm0-4H7V7h10v2z"/>
                  </svg>
                  <strong>Implementation Plan Active</strong>
                </div>
                <p>The detailed Implementation Plan has been opened as a file tab next to your code.</p>
                <p style={{ marginTop: '8px' }}>You can review and aggressively edit the plan there. Once you are happy with the steps, review the To Do tab here and hit <strong>Go</strong> (or just say "approve" in chat) to start building.</p>
                <button
                  className="agent-go-btn"
                  style={{ marginTop: '16px', background: 'rgba(255,255,255,0.1)' }}
                  onClick={() => setActiveFileId('plan:1')}
                >
                  View Plan File
                </button>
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
                    onClick={() => handleExecuteAll()}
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
