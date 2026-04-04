import React, { useCallback } from 'react';
import MonacoEditor, { loader } from '@monaco-editor/react';
import * as monaco from 'monaco-editor/esm/vs/editor/editor.api';
import { useApp } from '../AppContext';

loader.config({ monaco });

export default function Editor() {
  const { editorCode, setEditorCode, editorInstanceRef } = useApp();

  const handleMount = useCallback((editor: any) => {
    editorInstanceRef.current = editor;
  }, [editorInstanceRef]);

  const handleChange = useCallback((value: string | undefined) => {
    if (value !== undefined) setEditorCode(value);
  }, [setEditorCode]);

  return (
    <div className="editor-container">
      <MonacoEditor
        height="100%"
        language="cpp"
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
