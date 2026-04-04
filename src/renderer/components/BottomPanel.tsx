import React, { useState, useRef, useEffect } from 'react';
import { useApp } from '../AppContext';

const BAUD_RATES = [9600, 19200, 38400, 57600, 115200, 230400, 250000, 500000, 921600];

export default function BottomPanel() {
  const {
    outputLines, clearOutput,
    serialLines, clearSerial,
    selectedPort,
    isSerialConnected, setIsSerialConnected,
    activeBottomTab, setActiveBottomTab,
    appendSerial,
  } = useApp();

  const [baud, setBaud] = useState(115200);
  const [serialInput, setSerialInput] = useState('');
  const [connecting, setConnecting] = useState(false);
  const outputRef = useRef<HTMLDivElement>(null);
  const serialRef = useRef<HTMLDivElement>(null);

  // Auto-scroll output log
  useEffect(() => {
    if (outputRef.current) {
      outputRef.current.scrollTop = outputRef.current.scrollHeight;
    }
  }, [outputLines]);

  useEffect(() => {
    if (serialRef.current) {
      serialRef.current.scrollTop = serialRef.current.scrollHeight;
    }
  }, [serialLines]);

  const handleSerialConnect = async () => {
    if (!selectedPort) {
      appendSerial('[⚠] No port selected in toolbar\n');
      return;
    }
    setConnecting(true);
    try {
      if (isSerialConnected) {
        await window.electronAPI.serialDisconnect();
        setIsSerialConnected(false);
      } else {
        const result = await window.electronAPI.serialConnect({ port: selectedPort, baud });
        setIsSerialConnected(result.connected);
        if (result.connected) {
          appendSerial(`[✓] Connected to ${selectedPort} @ ${baud} baud\n`);
        }
      }
    } catch (e: any) {
      appendSerial(`[❌] ${e.message}\n`);
    }
    setConnecting(false);
  };

  const handleSerialSend = async () => {
    if (!serialInput.trim() || !isSerialConnected) return;
    await window.electronAPI.serialSend({ data: serialInput });
    appendSerial(`> ${serialInput}\n`);
    setSerialInput('');
  };

  const handleSerialKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') handleSerialSend();
  };

  // Colorize output lines
  const colorizeOutput = (text: string): React.ReactNode[] => {
    return text.split('\n').map((line, i) => {
      let cls = '';
      if (line.includes('❌') || line.toLowerCase().includes('error')) cls = 'line-error';
      else if (line.includes('✅') || line.toLowerCase().includes('success')) cls = 'line-success';
      else if (line.startsWith('▶') || line.startsWith('[✓]')) cls = 'line-info';
      else if (line.includes('warning')) cls = 'line-warn';
      return <span key={i} className={cls}>{line}{'\n'}</span>;
    });
  };

  return (
    <div className="bottom-panel">
      <div className="bottom-tabs">
        <button
          id="tab-output"
          className={`bottom-tab ${activeBottomTab === 'output' ? 'active' : ''}`}
          onClick={() => setActiveBottomTab('output')}
        >
          <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor">
            <path d="M20 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm-9 8H7v-2h4v2zm6-4H7V6h10v2z"/>
          </svg>
          Output
        </button>
        <button
          id="tab-serial"
          className={`bottom-tab ${activeBottomTab === 'serial' ? 'active' : ''}`}
          onClick={() => setActiveBottomTab('serial')}
        >
          <span className={`status-dot ${isSerialConnected ? 'connected' : ''}`} />
          Serial Monitor
        </button>

        <div className="bottom-tab-spacer" />

        {activeBottomTab === 'output' && (
          <button className="bottom-clear-btn" onClick={clearOutput}>Clear</button>
        )}
        {activeBottomTab === 'serial' && (
          <button className="bottom-clear-btn" onClick={clearSerial}>Clear</button>
        )}
      </div>

      {activeBottomTab === 'output' && (
        <div className="output-log" ref={outputRef}>
          {outputLines.map((line, i) => (
            <React.Fragment key={i}>{colorizeOutput(line)}</React.Fragment>
          ))}
        </div>
      )}

      {activeBottomTab === 'serial' && (
        <div className="serial-container">
          <div className="serial-toolbar">
            <span className={`status-dot ${isSerialConnected ? 'connected' : ''}`} />
            <span style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
              {isSerialConnected ? `${selectedPort} @ ${baud}` : 'Not connected'}
            </span>

            <select
              className="toolbar-select"
              value={baud}
              onChange={e => setBaud(Number(e.target.value))}
              disabled={isSerialConnected}
              style={{ padding: '3px 24px 3px 8px', fontSize: 11, marginLeft: 8 }}
            >
              {BAUD_RATES.map(r => <option key={r} value={r}>{r} baud</option>)}
            </select>

            <button
              id="serial-connect-btn"
              className={`serial-connect-btn ${isSerialConnected ? 'connected' : ''}`}
              onClick={handleSerialConnect}
              disabled={connecting}
              style={{ marginLeft: 8 }}
            >
              {connecting
                ? <span className="spinner" style={{ width: 11, height: 11 }} />
                : isSerialConnected ? 'Disconnect' : 'Connect'}
            </button>
          </div>

          <div className="serial-log" ref={serialRef}>
            {serialLines.map((line, i) => <span key={i}>{line}</span>)}
          </div>

          <div className="serial-input-row">
            <input
              id="serial-input"
              className="serial-input"
              value={serialInput}
              onChange={e => setSerialInput(e.target.value)}
              onKeyDown={handleSerialKeyDown}
              placeholder={isSerialConnected ? 'Send data… (Enter to send)' : 'Connect first…'}
              disabled={!isSerialConnected}
            />
            <button
              className="serial-send-btn"
              onClick={handleSerialSend}
              disabled={!isSerialConnected || !serialInput.trim()}
            >
              Send
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
