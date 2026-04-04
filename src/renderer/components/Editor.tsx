import React, { useCallback } from 'react';
import MonacoEditor, { loader } from '@monaco-editor/react';
import * as monaco from 'monaco-editor/esm/vs/editor/editor.api';
import { useApp } from '../AppContext';
import MarkdownViewer from './MarkdownViewer';

loader.config({ monaco });

export default function Editor() {
  const { editorCode, setEditorCode, editorInstanceRef, files, activeFileId } = useApp();

  const activeFile = files.find(f => f.id === activeFileId);
  const language = activeFile?.name.endsWith('.md') ? 'markdown' :
                   activeFile?.name.endsWith('.json') ? 'json' :
                   'cpp';

  const handleMount = useCallback((editor: any) => {
    editorInstanceRef.current = editor;
  }, [editorInstanceRef]);

  const handleChange = useCallback((value: string | undefined) => {
    if (value !== undefined) setEditorCode(value);
  }, [setEditorCode]);

  if (language === 'markdown') {
    return <MarkdownViewer />;
  }

  return (
    <div className="editor-container">
      <MonacoEditor
        height="100%"
        language={language}
        value={editorCode}
        theme="vs-dark"
        onChange={handleChange}
        onMount={handleMount}
        options={{
          fontSize: 14,
          fontFamily: "'JetBrains Mono', 'Fira Code', Consolas, monospace",
          fontLigatures: true,
          minimap: { enabled: false },
          scrollBeyondLastLine: false,
          lineNumbers: 'on',
          glyphMargin: false,
          folding: true,
          lineDecorationsWidth: 8,
          renderWhitespace: 'none',
          cursorStyle: 'line',
          cursorBlinking: 'smooth',
          smoothScrolling: true,
          automaticLayout: true,
          wordWrap: 'on',
          tabSize: 2,
          bracketPairColorization: { enabled: true },
          padding: { top: 16 },
          suggest: { snippetsPreventQuickSuggestions: false },
        }}
      />
    </div>
  );
}
