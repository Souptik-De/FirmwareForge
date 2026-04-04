import React from 'react';
import { useApp } from '../AppContext';

export default function FileTabs() {
  const { files, activeFileId, setActiveFileId, closeFile } = useApp();

  return (
    <div className="file-tabs-container">
      {files.map((file) => {
        const isActive = file.id === activeFileId;
        return (
          <div
            key={file.id}
            className={`file-tab ${isActive ? 'active' : ''}`}
            onClick={() => setActiveFileId(file.id)}
          >
            <span className="file-tab-name">{file.name}</span>
            <button
              className="file-tab-close"
              onClick={(e) => {
                e.stopPropagation();
                closeFile(file.id);
              }}
              title="Close"
            >
              ×
            </button>
            {isActive && <div className="file-tab-indicator" />}
          </div>
        );
      })}
    </div>
  );
}
