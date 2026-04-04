import React, { useState, useEffect, useCallback } from 'react';
import { useApp } from '../AppContext';

const BOARDS = [
  { name: 'Arduino Uno',          fqbn: 'arduino:avr:uno' },
  { name: 'Arduino Nano',         fqbn: 'arduino:avr:nano' },
  { name: 'Arduino Mega 2560',    fqbn: 'arduino:avr:mega' },
  { name: 'Arduino Leonardo',     fqbn: 'arduino:avr:leonardo' },
  { name: 'Arduino Pro Mini',     fqbn: 'arduino:avr:pro' },
  { name: 'ESP32 Dev Module',     fqbn: 'esp32:esp32:esp32' },
  { name: 'ESP32-S3',             fqbn: 'esp32:esp32:esp32s3' },
  { name: 'ESP32-CAM',            fqbn: 'esp32:esp32:esp32cam' },
  { name: 'ESP8266 NodeMCU',      fqbn: 'esp8266:esp8266:nodemcuv2' },
  { name: 'Raspberry Pi Pico',    fqbn: 'rp2040:rp2040:rpipico' },
  { name: 'Arduino Due',          fqbn: 'arduino:sam:arduino_due_x' },
];

const IconCheck = () => (
  <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor">
    <path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z"/>
  </svg>
);

const IconUpload = () => (
  <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor">
    <path d="M9 16h6v-6h4l-7-7-7 7h4zm-4 2h14v2H5z"/>
  </svg>
);

const IconRefresh = () => (
  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
    <path d="M1 4v6h6"/><path d="M3.51 15a9 9 0 1 0 .49-3"/>
  </svg>
);

const IconBolt = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
    <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/>
  </svg>
);

const IconBoardMgr = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
    <path d="M17 2H7a2 2 0 00-2 2v16a2 2 0 002 2h10a2 2 0 002-2V4a2 2 0 00-2-2zm-3 18H10v-1h4v1zm3-3H7V5h10v12z"/>
  </svg>
);

const IconLibMgr = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
    <path d="M4 6H2v14a2 2 0 002 2h14v-2H4V6zm16-4H8a2 2 0 00-2 2v12a2 2 0 002 2h12a2 2 0 002-2V4a2 2 0 00-2-2zm0 14H8V4h12v12z"/>
  </svg>
);

export default function Toolbar() {
  const { selectedBoard, setSelectedBoard, selectedPort, setSelectedPort,
          editorCode, setActiveBottomTab, appendOutput,
          handleNewSketch, handleOpenSketch,
          activeFileId, setActiveFileId, setFiles,
          setShowBoardManager, setShowLibraryManager } = useApp();

  const [ports, setPorts]       = useState<any[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [isCompiling, setIsCompiling] = useState(false);
  const [isUploading, setIsUploading] = useState(false);

  const refreshPorts = useCallback(async () => {
    setRefreshing(true);
    try {
      const result: any[] = await window.electronAPI.getPorts();
      setPorts(result || []);
      if (result?.length && !selectedPort) {
        setSelectedPort(portAddr(result[0]));
      }
    } catch {}
    setRefreshing(false);
  }, [selectedPort, setSelectedPort]);

  useEffect(() => { refreshPorts(); }, []);

  const portAddr  = (p: any) => p.port?.address ?? p.address ?? '';
  const portLabel = (p: any) => {
    const addr  = portAddr(p);
    const board = p.matching_boards?.[0]?.name ?? p.boards?.[0]?.name ?? '';
    return board ? `${addr}  (${board})` : addr;
  };

  const handleCompile = async () => {
    setIsCompiling(true);
    setActiveBottomTab('output');
    try {
      let finalSketchPath = '';
      if (activeFileId) {
        const result = await window.electronAPI.saveFileSketch({
          id: activeFileId, code: editorCode
        });
        if (result) {
          finalSketchPath = result.id;
          if (activeFileId.startsWith('untitled:') && result.id !== activeFileId) {
             setFiles(prev => prev.map(f => f.id === activeFileId ? { ...f, id: result.id, name: result.name } : f));
             setActiveFileId(result.id);
          }
        } else {
          throw new Error('Save cancelled');
        }
      }

      const sketchPath = finalSketchPath || await window.electronAPI.saveSketch({
        code: editorCode, boardName: selectedBoard.name,
      });
      await window.electronAPI.compile({ fqbn: selectedBoard.fqbn, sketchPath });
    } catch (e: any) {
      if (e.message !== 'Save cancelled') appendOutput(`\n❌ Error: ${e.message}\n`);
    }
    setIsCompiling(false);
  };

  const handleUpload = async () => {
    if (!selectedPort) { appendOutput('\n❌ No port selected!\n'); return; }
    setIsUploading(true);
    setActiveBottomTab('output');
    try {
      let finalSketchPath = '';
      if (activeFileId) {
        const result = await window.electronAPI.saveFileSketch({
          id: activeFileId, code: editorCode
        });
        if (result) {
          finalSketchPath = result.id;
          if (activeFileId.startsWith('untitled:') && result.id !== activeFileId) {
             setFiles(prev => prev.map(f => f.id === activeFileId ? { ...f, id: result.id, name: result.name } : f));
             setActiveFileId(result.id);
          }
        } else {
          throw new Error('Save cancelled');
        }
      }

      const sketchPath = finalSketchPath || await window.electronAPI.saveSketch({
        code: editorCode, boardName: selectedBoard.name,
      });
      await window.electronAPI.upload({ port: selectedPort, fqbn: selectedBoard.fqbn, sketchPath });
    } catch (e: any) {
      if (e.message !== 'Save cancelled') appendOutput(`\n❌ Error: ${e.message}\n`);
    }
    setIsUploading(false);
  };

  const busy = isCompiling || isUploading;

  return (
    <div className="toolbar">
      <div className="toolbar-logo">
        <IconBolt />
        <span>FirmwareForge</span>
      </div>

      <div className="toolbar-sep" />

      <span className="toolbar-label">Board</span>
      <select
        id="board-select"
        className="toolbar-select"
        value={selectedBoard.fqbn}
        onChange={e => {
          const b = BOARDS.find(b => b.fqbn === e.target.value) ?? BOARDS[5];
          setSelectedBoard(b);
        }}
      >
        {BOARDS.map(b => <option key={b.fqbn} value={b.fqbn}>{b.name}</option>)}
      </select>

      <div className="toolbar-sep" />

      <span className="toolbar-label">Port</span>
      <select
        id="port-select"
        className="toolbar-select"
        value={selectedPort}
        onChange={e => setSelectedPort(e.target.value)}
        style={{ maxWidth: 170 }}
      >
        <option value="">— Select Port —</option>
        {ports.map((p, i) => (
          <option key={i} value={portAddr(p)}>{portLabel(p)}</option>
        ))}
      </select>

      <button
        className="port-refresh-btn"
        onClick={refreshPorts}
        disabled={refreshing}
        title="Refresh serial ports"
      >
        {refreshing
          ? <span className="spinner accent" style={{ width: 12, height: 12 }} />
          : <IconRefresh />}
      </button>

      <div className="toolbar-sep" />

      <button
        id="btn-board-manager"
        className="toolbar-btn icon-btn"
        onClick={() => setShowBoardManager(true)}
        title="Board Manager — Install board platforms"
      >
        <IconBoardMgr />Boards
      </button>

      <button
        id="btn-library-manager"
        className="toolbar-btn icon-btn"
        onClick={() => setShowLibraryManager(true)}
        title="Library Manager — Search and install libraries"
      >
        <IconLibMgr />Libraries
      </button>

      <div className="toolbar-sep" />

      <button
        id="btn-compile"
        className="toolbar-btn compile"
        onClick={handleCompile}
        disabled={busy}
        title="Verify / Compile  (arduino-cli compile)"
      >
        {isCompiling ? <><span className="spinner" />Compiling…</> : <><IconCheck />Verify</>}
      </button>

      <button
        id="btn-upload"
        className="toolbar-btn upload"
        onClick={handleUpload}
        disabled={busy || !selectedPort}
        title={!selectedPort ? 'Select a port first' : 'Upload (arduino-cli upload)'}
      >
        {isUploading ? <><span className="spinner accent" />Uploading…</> : <><IconUpload />Upload</>}
      </button>

      <div className="toolbar-spacer" />

      <span style={{ fontSize: 11, color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
        {selectedBoard.name}
      </span>
    </div>
  );
}
