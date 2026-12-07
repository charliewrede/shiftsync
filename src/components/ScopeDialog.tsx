import { useState } from 'react';
import type { Scope } from '../lib/editing';
import { Modal } from './Modal';

export interface ScopeRequest {
  action: 'edit' | 'delete' | 'move';
  allowed: Scope[];
  resolve: (scope: Scope | null) => void;
}

const LABELS: Record<Scope, string> = {
  this: 'This event',
  following: 'This and following events',
  all: 'All events',
};

/** "Edit/Delete recurring event" chooser, like Google Calendar. */
export function ScopeDialog({ request }: { request: ScopeRequest }) {
  const [scope, setScope] = useState<Scope>(request.allowed[0]!);
  const title = request.action === 'delete' ? 'Delete recurring event' : 'Edit recurring event';
  return (
    <Modal
      title={title}
      size="sm"
      onClose={() => request.resolve(null)}
      footer={
        <>
          <button type="button" className="btn btn-text" onClick={() => request.resolve(null)}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" onClick={() => request.resolve(scope)} data-autofocus>
            OK
          </button>
        </>
      }
    >
      <fieldset className="radio-list">
        <legend className="visually-hidden">Apply to</legend>
        {request.allowed.map((s) => (
          <label key={s}>
            <input type="radio" name="scope" checked={scope === s} onChange={() => setScope(s)} />
            {LABELS[s]}
          </label>
        ))}
      </fieldset>
    </Modal>
  );
}
