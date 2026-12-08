import type { CheckIn, CheckInKind } from '../lib/types';
import { CHECK_IN_KINDS, describeCheckIn, newCheckIn, nextCheckIn, WEEKDAY_SHORT } from '../lib/checkins';
import { formatDay, formatTime, formatLocal } from '../lib/dates';
import { Icon } from './Modal';

const PRESETS: [string, number[]][] = [
  ['Every day', [0, 1, 2, 3, 4, 5, 6]],
  ['Weekdays', [1, 2, 3, 4, 5]],
  ['Weekends', [0, 6]],
];

/** Edit the list of check-ins: what, which days, what time, how often. */
export function CheckInsEditor({ checkIns, weekStartsOn, onChange }: { checkIns: CheckIn[]; weekStartsOn: 0 | 1; onChange: (next: CheckIn[]) => void }) {
  const update = (id: string, patch: Partial<CheckIn>) => onChange(checkIns.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  const order = weekStartsOn === 1 ? [1, 2, 3, 4, 5, 6, 0] : [0, 1, 2, 3, 4, 5, 6];
  const now = new Date();

  return (
    <div className="checkins">
      {checkIns.length === 0 && <p className="muted small">No check-ins. ShiftSync won’t nudge you, but event reminders still work.</p>}
      {checkIns.map((c) => {
        const next = nextCheckIn(c, now, weekStartsOn);
        const label = CHECK_IN_KINDS.find((k) => k.kind === c.kind)?.label ?? 'Check-in';
        return (
          <div key={c.id} className={`checkin${c.enabled ? '' : ' is-off'}`}>
            <div className="checkin-row">
              <label className="checkbox" title={c.enabled ? 'Turn off' : 'Turn on'}>
                <input type="checkbox" checked={c.enabled} onChange={(e) => update(c.id, { enabled: e.target.checked })} aria-label={`${label} on`} />
              </label>
              <select className="grow" value={c.kind} aria-label="What to remind you about" onChange={(e) => update(c.id, { kind: e.target.value as CheckInKind })}>
                {CHECK_IN_KINDS.map((k) => (
                  <option key={k.kind} value={k.kind}>
                    {k.label}
                  </option>
                ))}
              </select>
              <button type="button" className="icon-btn small" aria-label={`Remove ${label} check-in`} onClick={() => onChange(checkIns.filter((x) => x.id !== c.id))}>
                <Icon name="trash" size={18} />
              </button>
            </div>

            <div className="day-chips" role="group" aria-label="Days">
              {order.map((d) => {
                const on = c.days.includes(d);
                return (
                  <button
                    key={d}
                    type="button"
                    className={`day-chip${on ? ' on' : ''}`}
                    aria-pressed={on}
                    aria-label={WEEKDAY_SHORT[d]}
                    onClick={() => update(c.id, { days: on ? c.days.filter((x) => x !== d) : [...c.days, d].sort() })}
                  >
                    {WEEKDAY_SHORT[d]!.slice(0, 1)}
                  </button>
                );
              })}
              <span className="day-presets">
                {PRESETS.map(([name, days]) => (
                  <button key={name} type="button" className="link small" onClick={() => update(c.id, { days })}>
                    {name}
                  </button>
                ))}
              </span>
            </div>

            <div className="checkin-row wrap">
              <label className="field inline">
                <span>At</span>
                <input type="time" value={c.time} onChange={(e) => e.target.value && update(c.id, { time: e.target.value })} />
              </label>
              <label className="field inline">
                <span>Repeat</span>
                <select value={c.everyWeeks} onChange={(e) => update(c.id, { everyWeeks: Number(e.target.value), startDate: formatLocal(now).slice(0, 10) })}>
                  <option value={1}>Every week</option>
                  <option value={2}>Every 2 weeks</option>
                  <option value={3}>Every 3 weeks</option>
                  <option value={4}>Every 4 weeks</option>
                </select>
              </label>
              {c.everyWeeks > 1 && (
                <label className="field inline">
                  <span>Starting</span>
                  <input type="date" value={c.startDate} onChange={(e) => e.target.value && update(c.id, { startDate: e.target.value })} />
                </label>
              )}
            </div>

            <p className="muted small checkin-summary">
              {!c.days.length ? 'Pick at least one day.' : `${describeCheckIn(c)}${c.enabled && next ? ` · next ${formatDay(next)}, ${formatTime(formatLocal(next))}` : c.enabled ? '' : ' · off'}`}
            </p>
          </div>
        );
      })}
      <button type="button" className="btn btn-outline" onClick={() => onChange([...checkIns, newCheckIn()])}>
        <Icon name="plus" size={18} /> Add check-in
      </button>
    </div>
  );
}
