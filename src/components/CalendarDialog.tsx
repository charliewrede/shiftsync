import { useState } from 'react';
import type { Calendar } from '../lib/types';
import { nextColor, PALETTE } from '../lib/storage';
import { Icon, Modal } from './Modal';
import { PayEditor } from './PayEditor';

type Draft = Omit<Calendar, 'id' | 'order'>;

/** What a calendar's remote / in-person setting means for overlap warnings. */
export function locationHint(c: Pick<Calendar, 'kind' | 'remote'>): string {
  if (c.kind === 'job') {
    return c.remote
      ? 'Can overlap personal events. Overlapping another job is still flagged. Each shift can override this.'
      : 'Overlaps with other jobs and in-person events are flagged. Each shift can override this.';
  }
  return c.remote
    ? 'Remote events can overlap anything without a warning. Each event can override this.'
    : 'Overlaps with other in-person events are flagged; overlapping anything remote is fine. Each event can override this.';
}

/** Swatches for quick picks, plus a full color picker for anything else. */
export function ColorPicker({ value, onChange }: { value: string; onChange: (color: string) => void }) {
  const custom = !PALETTE.includes(value.toLowerCase());
  return (
    <div className="color-picker" role="radiogroup" aria-label="Color">
      {PALETTE.map((p) => (
        <button key={p} type="button" role="radio" aria-checked={value.toLowerCase() === p} aria-label={p} className={`swatch${value.toLowerCase() === p ? ' on' : ''}`} style={{ background: p }} onClick={() => onChange(p)}>
          {value.toLowerCase() === p && <Icon name="check" size={16} />}
        </button>
      ))}
      <label className={`swatch custom${custom ? ' on' : ''}`} style={custom ? { background: value } : undefined} title="Any color">
        <input type="color" value={value} onChange={(e) => onChange(e.target.value)} aria-label="Custom color" />
        {custom ? <Icon name="check" size={16} /> : <span aria-hidden>+</span>}
      </label>
    </div>
  );
}

/** Create a job or personal calendar, set up the way the user wants it. */
export function CalendarDialog({ calendars, initialKind = 'job', onAdd, onClose }: { calendars: Calendar[]; initialKind?: Calendar['kind']; onAdd: (draft: Draft) => void; onClose: () => void }) {
  const [draft, setDraft] = useState<Draft>(() => ({ name: '', color: nextColor(calendars), kind: initialKind, visible: true }));
  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));
  const name = draft.name.trim();
  const duplicate = calendars.some((c) => c.name.trim().toLowerCase() === name.toLowerCase());

  const submit = () => {
    if (!name) return;
    const { pay, remote, ...rest } = draft;
    // Pay only applies to jobs.
    onAdd({ ...rest, name, ...(remote ? { remote } : {}), ...(pay && draft.kind === 'job' ? { pay } : {}) });
  };

  return (
    <Modal
      title={draft.kind === 'job' ? 'Add a job' : 'Add a personal calendar'}
      onClose={onClose}
      footer={
        <>
          <span className="spacer" />
          <button type="button" className="btn btn-text" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" disabled={!name} onClick={submit}>
            Add
          </button>
        </>
      }
    >
      <form
        className="calendar-form"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <div className="kind-toggle" role="radiogroup" aria-label="Type">
          {(
            [
              ['job', 'Job', 'Shifts count toward hours and pay'],
              ['personal', 'Personal', 'Classes, gym, appointments, errands…'],
            ] as const
          ).map(([kind, label, hint]) => (
            <button key={kind} type="button" role="radio" aria-checked={draft.kind === kind} className={draft.kind === kind ? 'on' : ''} onClick={() => set({ kind })}>
              <strong>{label}</strong>
              <span className="small muted">{hint}</span>
            </button>
          ))}
        </div>

        <label className="field">
          <span>Name</span>
          <input
            value={draft.name}
            onChange={(e) => set({ name: e.target.value })}
            placeholder={draft.kind === 'job' ? 'e.g. Bookstore, Dog walking' : 'e.g. Classes, Gym, Family'}
            maxLength={60}
            data-autofocus
          />
          {duplicate && <span className="small muted">You already have a calendar with this name.</span>}
        </label>

        <div className="field">
          <span>Color</span>
          <ColorPicker value={draft.color} onChange={(color) => set({ color })} />
        </div>

        <label className="field inline">
          <span>{draft.kind === 'job' ? 'Work location' : 'Usually'}</span>
          <select value={draft.remote ? 'remote' : 'in-person'} onChange={(e) => set({ remote: e.target.value === 'remote' ? true : undefined })}>
            <option value="in-person">In person</option>
            <option value="remote">Remote</option>
          </select>
        </label>
        <p className="muted small hint-tight">{locationHint(draft)}</p>
        {draft.kind === 'job' && <PayEditor calendar={{ ...draft, id: 'new', name: name || 'this job' }} onChange={(pay) => set({ pay })} />}
        <p className="muted small">You can change any of this later in Settings → Calendars.</p>
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
