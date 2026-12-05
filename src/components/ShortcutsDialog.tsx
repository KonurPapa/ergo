import React from 'react';
import { Dialog, Kbd } from './ui';
import { ALT, ENTER, MOD, SHIFT } from '../lib/shortcuts';

interface ShortcutsDialogProps {
  isOpen: boolean;
  onClose: () => void;
}

const GROUPS: Array<{ title: string; items: Array<{ label: string; keys: string[] }> }> = [
  {
    title: 'Navigation',
    items: [
      { label: 'Command palette', keys: [MOD, 'K'] },
      { label: 'Ask Ergo (draft tasks)', keys: [SHIFT, MOD, 'D'] },
      { label: 'Show or hide detail pane', keys: [MOD, 'J'] },
      { label: 'Keyboard shortcuts', keys: [MOD, '/'] },
      { label: 'Settings', keys: [MOD, ','] },
    ],
  },
  {
    title: 'Tasks & runs',
    items: [
      { label: 'Run selected task', keys: [SHIFT, MOD, ENTER] },
      { label: 'Stop active run', keys: [SHIFT, MOD, '.'] },
      { label: 'Show or hide formatting toolbar', keys: [SHIFT, MOD, 'T'] },
    ],
  },
  {
    title: 'Board (Kanban)',
    items: [
      { label: 'Move card up or down in lane', keys: [ALT, '↑ / ↓'] },
      { label: 'Move card to previous or next lane', keys: [ALT, '← / →'] },
      { label: 'Open selected card', keys: ['Enter'] },
    ],
  },
  {
    title: 'Editor',
    items: [
      { label: 'Indent subtask', keys: ['Tab'] },
      { label: 'Outdent subtask', keys: [SHIFT, 'Tab'] },
    ],
  },
];

export const ShortcutsDialog: React.FC<ShortcutsDialogProps> = ({ isOpen, onClose }) => {
  if (!isOpen) return null;
  return (
    <Dialog
      title="Keyboard shortcuts"
      description="Quick keys for navigating, organizing tasks, and managing runs."
      onClose={onClose}
      width={480}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
        {GROUPS.map((group) => (
          <section key={group.title} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
            <h3
              style={{
                margin: 0,
                fontSize: 'calc(11px * var(--type-scale))',
                fontWeight: 600,
                textTransform: 'uppercase',
                letterSpacing: '0.04em',
                color: 'var(--ink-subtle)',
              }}
            >
              {group.title}
            </h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {group.items.map((item) => (
                <div
                  key={item.label}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                    fontSize: 'calc(12.5px * var(--type-scale))',
                    color: 'var(--ink)',
                    padding: '4px 0',
                    borderBottom: '1px solid var(--line)',
                  }}
                >
                  <span>{item.label}</span>
                  <Kbd keys={item.keys} />
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>
    </Dialog>
  );
};
