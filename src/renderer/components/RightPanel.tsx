import React from 'react';
import { useApp } from '../AppContext';
import ChatTab from './ChatTab';
import PlanTab from './PlanTab';
import TodoTab from './TodoTab';

const tabs = [
  {
    id: 'chat' as const,
    label: 'Chat',
    icon: (
      <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor">
        <path d="M20 2H4c-1.1 0-2 .9-2 2v18l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2z"/>
      </svg>
    ),
  },
  {
    id: 'plan' as const,
    label: 'Plan',
    icon: (
      <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor">
        <path d="M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm-7 3c1.93 0 3.5 1.57 3.5 3.5S13.93 13 12 13s-3.5-1.57-3.5-3.5S10.07 6 12 6zm7 13H5v-.23c0-.62.28-1.2.76-1.58C7.47 15.82 9.64 15 12 15s4.53.82 6.24 2.19c.48.38.76.97.76 1.58V19z"/>
      </svg>
    ),
  },
  {
    id: 'todo' as const,
    label: 'Todo',
    icon: (
      <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor">
        <path d="M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm-9 14l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z"/>
      </svg>
    ),
  },
];

export default function RightPanel() {
  const { activeRightTab, setActiveRightTab } = useApp();

  return (
    <div className="right-panel">
      <div className="panel-tabs">
        {tabs.map(t => (
          <button
            key={t.id}
            id={`tab-${t.id}`}
            className={`panel-tab ${activeRightTab === t.id ? 'active' : ''}`}
            onClick={() => setActiveRightTab(t.id)}
          >
            {t.icon}
            {t.label}
          </button>
        ))}
      </div>

      <div className="panel-content">
        {activeRightTab === 'chat' && <ChatTab />}
        {activeRightTab === 'plan' && <PlanTab />}
        {activeRightTab === 'todo' && <TodoTab />}
      </div>
    </div>
  );
}
