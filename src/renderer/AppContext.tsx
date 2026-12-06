import React, { createContext, useContext, useState, useRef, useCallback, useEffect } from 'react';

export type Message = { role: 'user' | 'assistant'; content: string; proposedCode?: string; diffState?: 'pending' | 'accepted' | 'rejected' };
export interface BoardOption { name: string; fqbn: string; }
export interface AppFile {
  id: string; name: string; code: string; circuitJson?: string;
  // User customizations layered on the generated diagram (cleared whenever
  // a new circuitJson is generated for the file)
  wireColors?: Record<string, string>;
  partColors?: Record<string, string>;
  partPositions?: Record<string, { left: number; top: number }>;
}
export interface TodoItem { text: string; done: boolean; }

export type AgentMode = 'chat' | 'planning' | 'fast';

interface AppState {
  // Editor & Files
  files: AppFile[];
  setFiles: React.Dispatch<React.SetStateAction<AppFile[]>>;
  activeFileId: string | null;
  setActiveFileId: (id: string | null) => void;
  editorCode: string;
  setEditorCode: (code: string) => void;
  editorViewMode: 'code' | 'simulate';
  setEditorViewMode: (mode: 'code' | 'simulate') => void;
  circuitJson: string | null;
  setCircuitJson: (json: string | null) => void;
  wireColors: Record<string, string>;
  partColors: Record<string, string>;
  partPositions: Record<string, { left: number; top: number }>;
  setWireColorOverride: (key: string, color: string | null) => void;
  setPartColorOverride: (partId: string, color: string | null) => void;
  setPartPositionOverride: (partId: string, pos: { left: number; top: number } | null) => void;
  handleNewSketch: () => void;
  handleOpenSketch: () => Promise<void>;
  closeFile: (id: string) => void;
  editorInstanceRef: React.MutableRefObject<any>;

  // Board / Port
  selectedBoard: BoardOption;
  setSelectedBoard: (b: BoardOption) => void;
  selectedPort: string;
  setSelectedPort: (p: string) => void;

  // Agent Mode
  agentMode: AgentMode;
  setAgentMode: (m: AgentMode) => void;

  // Chat (guidance mode)
  chatMessages: Message[];
  setChatMessages: React.Dispatch<React.SetStateAction<Message[]>>;

  // Planning mode
  planMessages: Message[];
  setPlanMessages: React.Dispatch<React.SetStateAction<Message[]>>;
  plan: string;
  setPlan: (p: string) => void;
  todoItems: TodoItem[];
  setTodoItems: React.Dispatch<React.SetStateAction<TodoItem[]>>;
  isExecutingPlan: boolean;
  setIsExecutingPlan: (v: boolean) => void;

  // Fast mode
  fastMessages: Message[];
  setFastMessages: React.Dispatch<React.SetStateAction<Message[]>>;

  // Output log
  outputLines: string[];
  appendOutput: (line: string) => void;
  clearOutput: () => void;

  // Serial
  serialLines: string[];
  appendSerial: (line: string) => void;
  clearSerial: () => void;
  isSerialConnected: boolean;
  setIsSerialConnected: (v: boolean) => void;

  // Active bottom tab
  activeBottomTab: 'output' | 'serial';
  setActiveBottomTab: (t: 'output' | 'serial') => void;

  // Modals
  showBoardManager: boolean;
  setShowBoardManager: (v: boolean) => void;
  showLibraryManager: boolean;
  setShowLibraryManager: (v: boolean) => void;

  // Library install suggestions
  suggestedLibraries: string[];
  setSuggestedLibraries: React.Dispatch<React.SetStateAction<string[]>>;
}

const AppContext = createContext<AppState | null>(null);

const DEFAULT_SKETCH = `// FirmwareForge — AI-Native Hardware IDE
// Start coding or use the Agent panel to describe your project

#include <Arduino.h>

void setup() {
  Serial.begin(115200);
  Serial.println("FirmwareForge ready!");
}

void loop() {
  // Your code here
  delay(1000);
}
`;

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [files, setFiles] = useState<AppFile[]>([{
    id: 'untitled:1',
    name: 'untitled.ino',
    code: DEFAULT_SKETCH
  }]);
  const [activeFileId, setActiveFileId] = useState<string | null>('untitled:1');

  const [editorViewMode, setEditorViewMode] = useState<'code' | 'simulate'>('code');

  const activeFile = files.find(f => f.id === activeFileId);
  const editorCode = activeFile ? activeFile.code : '';
  const circuitJson = activeFile?.circuitJson || null;

  const setEditorCode = useCallback((code: string) => {
    setFiles(prev => prev.map(f => f.id === activeFileId ? { ...f, code } : f));
  }, [activeFileId]);

  const setCircuitJson = useCallback((json: string | null) => {
    setFiles(prev => prev.map(f => {
      if (f.id !== activeFileId) return f;
      const changed = f.circuitJson !== (json || undefined);
      return {
        ...f,
        circuitJson: json || undefined,
        // A fresh diagram invalidates recolors/positions made for the old one
        wireColors: changed ? undefined : f.wireColors,
        partColors: changed ? undefined : f.partColors,
        partPositions: changed ? undefined : f.partPositions,
      };
    }));
  }, [activeFileId]);

  const wireColors = activeFile?.wireColors || {};
  const partColors = activeFile?.partColors || {};
  const partPositions = activeFile?.partPositions || {};

  const updateOverride = useCallback((field: 'wireColors' | 'partColors' | 'partPositions', key: string, value: any) => {
    setFiles(prev => prev.map(f => {
      if (f.id !== activeFileId) return f;
      const next = { ...((f as any)[field] || {}) };
      if (value == null) delete next[key]; else next[key] = value;
      return { ...f, [field]: next };
    }));
  }, [activeFileId]);

  const setWireColorOverride = useCallback((key: string, color: string | null) =>
    updateOverride('wireColors', key, color), [updateOverride]);
  const setPartColorOverride = useCallback((partId: string, color: string | null) =>
    updateOverride('partColors', partId, color), [updateOverride]);
  const setPartPositionOverride = useCallback((partId: string, pos: { left: number; top: number } | null) =>
    updateOverride('partPositions', partId, pos), [updateOverride]);

  const handleNewSketch = useCallback(async () => {
    try {
      const result = await window.electronAPI.saveFileSketch({
         id: 'untitled:new_sketch.ino',
         code: DEFAULT_SKETCH
      });
      if (result) {
        const newFile = { id: result.id, name: result.name, code: DEFAULT_SKETCH };
        setFiles(prev => [...prev, newFile]);
        setActiveFileId(result.id);
      }
    } catch (e) {
      console.error(e);
    }
  }, []);

  const handleOpenSketch = useCallback(async () => {
    try {
      const file = await window.electronAPI.openSketch();
      if (file) {
        setFiles(prev => {
          if (!prev.find(f => f.id === file.id)) {
            return [...prev, file];
          }
          return prev.map(f => f.id === file.id ? file : f);
        });
        setActiveFileId(file.id);
      }
    } catch (e) {
      console.error(e);
    }
  }, []);

  const closeFile = useCallback((id: string) => {
    setFiles(prev => {
      const newFiles = prev.filter(f => f.id !== id);
      if (activeFileId === id) {
        setActiveFileId(newFiles.length > 0 ? newFiles[newFiles.length - 1].id : null);
      }
      return newFiles;
    });
  }, [activeFileId]);

  const editorInstanceRef = useRef<any>(null);

  const [selectedBoard, setSelectedBoard] = useState<BoardOption>({
    name: 'ESP32 Dev Module',
    fqbn: 'esp32:esp32:esp32',
  });
  const [selectedPort, setSelectedPort] = useState('');

  // Agent state
  const [agentMode, setAgentMode] = useState<AgentMode>('planning');
  const [chatMessages, setChatMessages] = useState<Message[]>([]);
  const [planMessages, setPlanMessages] = useState<Message[]>([]);
  const [fastMessages, setFastMessages] = useState<Message[]>([]);
  const [plan, setPlan] = useState('');
  const [todoItems, setTodoItems] = useState<TodoItem[]>([]);
  const [isExecutingPlan, setIsExecutingPlan] = useState(false);

  const [outputLines, setOutputLines] = useState<string[]>([
    '▶ FirmwareForge ready. Select a board and port to compile.',
  ]);
  const [serialLines, setSerialLines] = useState<string[]>([
    '[Serial monitor disconnected]',
  ]);
  const [isSerialConnected, setIsSerialConnected] = useState(false);

  const [activeBottomTab, setActiveBottomTab] = useState<'output' | 'serial'>('output');

  const [showBoardManager, setShowBoardManager] = useState(false);
  const [showLibraryManager, setShowLibraryManager] = useState(false);
  const [suggestedLibraries, setSuggestedLibraries] = useState<string[]>([]);

  const appendOutput = useCallback((line: string) => {
    setOutputLines((prev) => [...prev, line]);
  }, []);

  const clearOutput = useCallback(() => setOutputLines([]), []);

  const appendSerial = useCallback((line: string) => {
    setSerialLines((prev) => [...prev.slice(-800), line]);
  }, []);

  const clearSerial = useCallback(() => setSerialLines([]), []);

  useEffect(() => {
    const unsub = window.electronAPI.onMenuAction((action) => {
      if (action === 'new-sketch') handleNewSketch();
      if (action === 'open-sketch') handleOpenSketch();
    });
    return () => unsub();
  }, [handleNewSketch, handleOpenSketch]);

  return (
    <AppContext.Provider value={{
      files, setFiles, activeFileId, setActiveFileId,
      editorCode, setEditorCode,
      editorViewMode, setEditorViewMode,
      circuitJson, setCircuitJson,
      wireColors, partColors, partPositions,
      setWireColorOverride, setPartColorOverride, setPartPositionOverride,
      handleNewSketch, handleOpenSketch, closeFile,
      editorInstanceRef,
      selectedBoard, setSelectedBoard,
      selectedPort, setSelectedPort,
      agentMode, setAgentMode,
      chatMessages, setChatMessages,
      planMessages, setPlanMessages,
      fastMessages, setFastMessages,
      plan, setPlan,
      todoItems, setTodoItems,
      isExecutingPlan, setIsExecutingPlan,
      outputLines, appendOutput, clearOutput,
      serialLines, appendSerial, clearSerial,
      isSerialConnected, setIsSerialConnected,
      activeBottomTab, setActiveBottomTab,
      showBoardManager, setShowBoardManager,
      showLibraryManager, setShowLibraryManager,
      suggestedLibraries, setSuggestedLibraries,
    }}>
      {children}
    </AppContext.Provider>
  );
};

export const useApp = (): AppState => {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be inside AppProvider');
  return ctx;
};
