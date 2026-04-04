import React, { useEffect } from 'react';
import { AppProvider, useApp } from './AppContext';
import Toolbar from './components/Toolbar';
import Editor from './components/Editor';
import FileTabs from './components/FileTabs';
import RightPanel from './components/RightPanel';
import BottomPanel from './components/BottomPanel';
import BoardManagerModal from './components/BoardManagerModal';
import LibraryManagerModal from './components/LibraryManagerModal';

const AppShell: React.FC = () => {
  const { appendOutput, appendSerial, showBoardManager, showLibraryManager } = useApp();

  // Wire up IPC data streams
  useEffect(() => {
    const unsubOutput = window.electronAPI.onOutputData((data) => {
      appendOutput(data);
    });
    const unsubSerial = window.electronAPI.onSerialData((data) => {
      appendSerial(data);
    });
    return () => {
      unsubOutput();
      unsubSerial();
    };
  }, [appendOutput, appendSerial]);

  return (
    <div className="app">
      <Toolbar />
      <div className="main-content">
        <div className="editor-area" style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
          <FileTabs />
          <Editor />
        </div>
        <RightPanel />
      </div>
      <BottomPanel />

      {/* Modals */}
      {showBoardManager && <BoardManagerModal />}
      {showLibraryManager && <LibraryManagerModal />}
    </div>
  );
};

const App: React.FC = () => (
  <AppProvider>
    <AppShell />
  </AppProvider>
);

export default App;
