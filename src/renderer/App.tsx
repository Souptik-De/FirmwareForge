import React, { useEffect } from 'react';
import { AppProvider, useApp } from './AppContext';
import Toolbar from './components/Toolbar';
import Editor from './components/Editor';
import FileTabs from './components/FileTabs';
import AgentPanel from './components/AgentPanel';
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
        <div className="editor-pane">
          <div className="editor-area">
            <FileTabs />
            <Editor />
          </div>
          <BottomPanel />
        </div>
        <AgentPanel />
      </div>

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
