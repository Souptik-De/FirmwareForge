import React, { createContext, useContext, useState, useRef, useCallback, useEffect } from 'react';

export type Message = { role: 'user' | 'assistant'; content: string };
export interface BoardOption { name: string; fqbn: string; }
export interface AppFile { id: string; name: string; code: string; }

interface AppState {
  // Editor & Files
  files: AppFile[];
  setFiles: React.Dispatch<React.SetStateAction<AppFile[]>>;
  activeFileId: string | null;
  setActiveFileId: (id: string | null) => void;
  editorCode: string;
  setEditorCode: (code: string) => void;
  handleNewSketch: () => void;
  handleOpenSketch: () => Promise<void>;
  closeFile: (id: string) => void;
  editorInstanceRef: React.MutableRefObject<any>;

  // Board / Port
  selectedBoard: BoardOption;
  setSelectedBoard: (b: BoardOption) => void;
  selectedPort: string;
  setSelectedPort: (p: string) => void;

  // Chat
  messages: Message[];
  setMessages: React.Dispatch<React.SetStateAction<Message[]>>;

  // Plan
  plan: string;
  setPlan: (p: string) => void;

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

  // Active tabs
  activeRightTab: 'chat' | 'plan' | 'todo';
  setActiveRightTab: (t: 'chat' | 'plan' | 'todo') => void;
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

const DEFAULT_SKETCH = `// FirmwareForge — AI-Native Arduino IDE
// Start coding or use Chat tab to describe your project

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

  const activeFile = files.find(f => f.id === activeFileId);
  const editorCode = activeFile ? activeFile.code : '';

  const setEditorCode = useCallback((code: string) => {
    setFiles(prev => prev.map(f => f.id === activeFileId ? { ...f, code } : f));
  }, [activeFileId]);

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

  const [messages, setMessages] = useState<Message[]>([]);
  const [plan, setPlan] = useState('');

  const [outputLines, setOutputLines] = useState<string[]>([
    '▶ FirmwareForge ready. Select a board and port to compile.',
  ]);
  const [serialLines, setSerialLines] = useState<string[]>([
    '[Serial monitor disconnected]',
  ]);
  const [isSerialConnected, setIsSerialConnected] = useState(false);

  const [activeRightTab, setActiveRightTab] = useState<'chat' | 'plan' | 'todo'>('chat');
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
      editorCode, setEditorCode, handleNewSketch, handleOpenSketch, closeFile,
      editorInstanceRef,
      selectedBoard, setSelectedBoard,
      selectedPort, setSelectedPort,
      messages, setMessages,
      plan, setPlan,
      outputLines, appendOutput, clearOutput,
      serialLines, appendSerial, clearSerial,
      isSerialConnected, setIsSerialConnected,
      activeRightTab, setActiveRightTab,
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
