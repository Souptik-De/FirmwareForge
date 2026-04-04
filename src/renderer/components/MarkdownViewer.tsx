import React, { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { useApp } from '../AppContext';

interface CommentableBlockProps {
  node: any;
  children: React.ReactNode;
  elementName: string;
}

const CommentableBlock: React.FC<CommentableBlockProps> = ({ node, children, elementName }) => {
  const { files, activeFileId, setEditorCode } = useApp();
  const [showInput, setShowInput] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [isHovered, setIsHovered] = useState(false);

  const activeFile = files.find(f => f.id === activeFileId);
  if (!activeFile) return <>{children}</>;

  const handleSaveComment = () => {
    if (!commentText.trim()) {
      setShowInput(false);
      return;
    }

    const { position } = node;
    const textLines = activeFile.code.split('\n');

    if (position && position.end && position.end.line) {
      // position.end.line is 1-indexed. We want to insert after this line.
      const lineIndex = position.end.line;
      textLines.splice(lineIndex, 0, `\n> **User:** ${commentText}\n`);
      const newCode = textLines.join('\n');
      setEditorCode(newCode);
    } else {
      // Fallback if no position: just append to the very end
      setEditorCode(activeFile.code + `\n\n> **User:** ${commentText}\n`);
    }

    setCommentText('');
    setShowInput(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSaveComment();
    }
  };

  const Component = elementName as keyof JSX.IntrinsicElements;

  return (
    <div 
      className="commentable-block"
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      style={{ position: 'relative', marginBottom: '8px' }}
    >
      <Component>{children}</Component>
      
      {isHovered && !showInput && (
        <button
          onClick={(e) => { e.preventDefault(); setShowInput(true); setIsHovered(false); }}
          className="add-comment-btn"
          style={{
            position: 'absolute',
            top: '-10px',
            right: 0,
            background: 'var(--accent)',
            color: 'white',
            border: 'none',
            borderRadius: '4px',
            padding: '2px 8px',
            fontSize: '11px',
            cursor: 'pointer',
            opacity: 0.8,
            zIndex: 10
          }}
        >
          💬 Add Comment
        </button>
      )}

      {showInput && (
        <div className="comment-input-area" style={{ marginTop: '8px', marginBottom: '16px', display: 'flex', gap: '8px' }}>
          <input
            autoFocus
            type="text"
            placeholder="Add your review comment here... (Enter to save)"
            value={commentText}
            onChange={(e) => setCommentText(e.target.value)}
            onKeyDown={handleKeyDown}
            style={{
              flex: 1,
              padding: '6px 12px',
              borderRadius: '4px',
              border: '1px solid var(--border)',
              background: 'rgba(0,0,0,0.2)',
              color: 'var(--text-primary)'
            }}
          />
          <button 
            onClick={handleSaveComment}
            style={{
              background: 'var(--accent)',
              color: 'white',
              border: 'none',
              borderRadius: '4px',
              padding: '6px 12px',
              cursor: 'pointer'
            }}
          >
            Save
          </button>
          <button 
            onClick={() => setShowInput(false)}
            style={{
              background: 'transparent',
              color: 'var(--text-muted)',
              border: '1px solid var(--border)',
              borderRadius: '4px',
              padding: '6px 12px',
              cursor: 'pointer'
            }}
          >
            Cancel
          </button>
        </div>
      )}
    </div>
  );
};

export default function MarkdownViewer() {
  const { files, activeFileId, setEditorCode } = useApp();
  const [isRawMode, setIsRawMode] = useState(false);

  const activeFile = files.find(f => f.id === activeFileId);
  const content = activeFile ? activeFile.code : '';

  if (isRawMode) {
    return (
      <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
        <div style={{ display: 'flex', justifyContent: 'flex-end', padding: '8px' }}>
          <button onClick={() => setIsRawMode(false)} className="send-btn" style={{ padding: '4px 12px' }}>
            Switch to Visual Preview
          </button>
        </div>
        <textarea
          style={{
            flex: 1,
            width: '100%',
            background: 'var(--bg-editor)',
            color: 'var(--text-primary)',
            padding: '16px',
            border: 'none',
            outline: 'none',
            resize: 'none',
            fontFamily: 'monospace'
          }}
          value={content}
          onChange={(e) => setEditorCode(e.target.value)}
        />
      </div>
    );
  }

  return (
    <div style={{ position: 'relative', height: '100%', overflow: 'auto', background: 'var(--bg-editor)' }}>
      <div style={{ position: 'sticky', top: 0, display: 'flex', justifyContent: 'flex-end', padding: '16px', zIndex: 100 }}>
        <button onClick={() => setIsRawMode(true)} className="send-btn" style={{ padding: '4px 12px', background: 'rgba(255,255,255,0.1)' }}>
          {`</> Edit Raw Markdown`}
        </button>
      </div>
      <div style={{ padding: '0 40px 40px', maxWidth: '800px', margin: '0 auto', color: 'var(--text-primary)' }} className="plan-md">
        <ReactMarkdown
          remarkPlugins={[remarkGfm]}
          components={{
            p: ({ node, children }) => <CommentableBlock node={node} elementName="p">{children}</CommentableBlock>,
            li: ({ node, children }) => <CommentableBlock node={node} elementName="li">{children}</CommentableBlock>,
            h1: ({ node, children }) => <CommentableBlock node={node} elementName="h1">{children}</CommentableBlock>,
            h2: ({ node, children }) => <CommentableBlock node={node} elementName="h2">{children}</CommentableBlock>,
            h3: ({ node, children }) => <CommentableBlock node={node} elementName="h3">{children}</CommentableBlock>,
            h4: ({ node, children }) => <CommentableBlock node={node} elementName="h4">{children}</CommentableBlock>,
            h5: ({ node, children }) => <CommentableBlock node={node} elementName="h5">{children}</CommentableBlock>,
            h6: ({ node, children }) => <CommentableBlock node={node} elementName="h6">{children}</CommentableBlock>
          }}
        >
          {content}
        </ReactMarkdown>
      </div>
    </div>
  );
}
