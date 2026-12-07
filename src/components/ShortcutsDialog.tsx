import { Modal } from './Modal';

export const SHORTCUTS: [string, string][] = [
  ['c', 'Create event'],
  ['t', 'Go to today'],
  ['j / →', 'Next period'],
  ['k / ←', 'Previous period'],
  ['d', 'Day view'],
  ['x', '3-day view'],
  ['w', 'Week view'],
  ['m', 'Month view'],
  ['a', 'Schedule (agenda) view'],
  ['p', 'Plan my week'],
  ['/', 'Search'],
  ['e', 'Edit the open event'],
  ['Delete', 'Delete the open event'],
  ['⌘Z / Ctrl+Z', 'Undo'],
  ['?', 'Show shortcuts'],
];

export function ShortcutsDialog({ onClose }: { onClose: () => void }) {
  return (
    <Modal title="Keyboard shortcuts" size="sm" onClose={onClose}>
      <dl className="shortcuts">
        {SHORTCUTS.map(([key, label]) => (
          <div key={key}>
            <dt>
              <kbd>{key}</kbd>
            </dt>
            <dd>{label}</dd>
          </div>
        ))}
      </dl>
    </Modal>
  );
}
