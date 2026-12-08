import { useMemo, useState, type FormEvent } from 'react';
import type { CalEvent, Calendar, Frequency, Recurrence } from '../lib/types';
import type { EventDraft } from '../lib/editing';
import { addDays, combine, dateOf, formatLocal, formatTime, minutesBetween, parseLocal, timeOf, toDateKey } from '../lib/dates';
import { commonTimes } from '../lib/planning';
import { describeRate, payRates, rateFor, shiftPay } from '../lib/pay';
import { describeRecurrence } from '../lib/recurrence';
import { describeOffset } from '../lib/notifications';
import { Modal } from './Modal';

export const REMINDER_OPTIONS: (number | null)[] = [null, 0, 5, 10, 15, 30, 60, 120, 1440, 2880, 10080];
const reminderLabel = (m: number | null) => (m === null ? 'No reminder' : m === 0 ? 'At start time' : `${describeOffset(m)} before`);

const usd = (n: number) => new Intl.NumberFormat(undefined, { style: 'currency', currency: 'USD', maximumFractionDigits: 2 }).format(n);

const WEEKDAY_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const NEW_CALENDAR = '__new__';

type Preset = 'none' | 'daily' | 'weekly' | 'weekdays' | 'monthly' | 'yearly' | 'custom';

function presetOf(rule: Recurrence | undefined, start: string): Preset {
  if (!rule) return 'none';
  if (rule.interval !== 1 || rule.end.type !== 'never') return 'custom';
  const day = parseLocal(start).getDay();
  const days = rule.byWeekday ?? [day];
  if (rule.freq === 'daily') return 'daily';
  if (rule.freq === 'weekly' && days.length === 1 && days[0] === day) return 'weekly';
  if (rule.freq === 'weekly' && days.join() === '1,2,3,4,5') return 'weekdays';
  if (rule.freq === 'monthly') return 'monthly';
  if (rule.freq === 'yearly') return 'yearly';
  return 'custom';
}

function ruleForPreset(preset: Preset, start: string): Recurrence | undefined {
  const day = parseLocal(start).getDay();
  const never = { type: 'never' } as const;
  switch (preset) {
    case 'none':
      return undefined;
    case 'daily':
      return { freq: 'daily', interval: 1, end: never };
    case 'weekly':
    case 'custom':
      return { freq: 'weekly', interval: 1, byWeekday: [day], end: never };
    case 'weekdays':
      return { freq: 'weekly', interval: 1, byWeekday: [1, 2, 3, 4, 5], end: never };
    case 'monthly':
      return { freq: 'monthly', interval: 1, end: never };
    case 'yearly':
      return { freq: 'yearly', interval: 1, end: never };
  }
}

export interface EventEditorProps {
  title: string;
  initial: EventDraft;
  calendars: Calendar[];
  events: CalEvent[];
  onSave: (draft: EventDraft) => void;
  onCancel: () => void;
  /** Open the "add calendar" form; resolves to the new calendar's id, or null if cancelled. */
  onNewCalendar?: () => Promise<string | null>;
  onDelete?: () => void;
}

export function EventEditor({ title, initial, calendars, events, onSave, onCancel, onDelete, onNewCalendar }: EventEditorProps) {
  const [draft, setDraft] = useState<EventDraft>(initial);
  const [showCustom, setShowCustom] = useState(() => presetOf(initial.recurrence, initial.start) === 'custom');
  const [error, setError] = useState<string | null>(null);
  const set = (patch: Partial<EventDraft>) => setDraft((d) => ({ ...d, ...patch }));

  const calendar = calendars.find((c) => c.id === draft.calendarId);
  const rates = payRates(calendar);
  const rate = rateFor(calendar, draft.payRateId);
  const presets = useMemo(() => commonTimes(events, draft.calendarId), [events, draft.calendarId]);
  const startDate = dateOf(draft.start);
  // All-day events store an exclusive end; the form shows the inclusive last day.
  const endDateShown = draft.allDay ? toDateKey(addDays(parseLocal(dateOf(draft.end)), -1)) : dateOf(draft.end);
  const preset = showCustom ? 'custom' : presetOf(draft.recurrence, draft.start);

  const setStart = (start: string) => {
    // Keep the duration when the start moves, like Google Calendar.
    const duration = minutesBetween(draft.start, draft.end);
    const end = new Date(parseLocal(start));
    if (draft.allDay) end.setDate(end.getDate() + Math.max(1, Math.round(duration / 1440)));
    else end.setMinutes(end.getMinutes() + duration);
    let recurrence = draft.recurrence;
    // "Weekly on Monday" follows the event if it moves to Tuesday.
    const oldDay = parseLocal(draft.start).getDay();
    if (recurrence?.freq === 'weekly' && recurrence.byWeekday?.length === 1 && recurrence.byWeekday[0] === oldDay) {
      recurrence = { ...recurrence, byWeekday: [parseLocal(start).getDay()] };
    }
    set({ start, end: formatLocal(end), recurrence });
  };

  const setAllDay = (allDay: boolean) => {
    if (allDay) {
      const lastDay = dateOf(draft.end) > startDate ? dateOf(draft.end) : startDate;
      set({ allDay, start: combine(startDate, '00:00'), end: combine(toDateKey(addDays(parseLocal(lastDay), 1)), '00:00') });
    } else {
      set({ allDay, start: combine(startDate, '09:00'), end: combine(startDate, '10:00') });
    }
  };

  const applyPreset = (p: { start: string; end: string }) => {
    const endDate = p.end <= p.start ? toDateKey(addDays(parseLocal(startDate), 1)) : startDate; // overnight shift
    set({ start: combine(startDate, p.start), end: combine(endDate, p.end) });
  };

  const setRule = (patch: Partial<Recurrence>) => {
    const base = draft.recurrence ?? ruleForPreset('custom', draft.start)!;
    set({ recurrence: { ...base, ...patch } });
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!draft.allDay && draft.end <= draft.start) return setError('End time must be after the start time.');
    const rule = draft.recurrence;
    if (rule?.end.type === 'until' && rule.end.date < startDate) return setError('The repeat end date is before the first event.');
    if (rule?.freq === 'weekly' && rule.byWeekday && rule.byWeekday.length === 0) return setError('Pick at least one day of the week.');
    onSave(draft);
  };

  return (
    <Modal
      title={title}
      onClose={onCancel}
      footer={
        <>
          {onDelete && (
            <button type="button" className="btn btn-danger-text" onClick={onDelete}>
              Delete
            </button>
          )}
          <span className="spacer" />
          <button type="button" className="btn btn-text" onClick={onCancel}>
            Cancel
          </button>
          <button type="submit" form="event-form" className="btn btn-primary">
            Save
          </button>
        </>
      }
    >
      <form id="event-form" className="event-form" onSubmit={submit} noValidate>
        <input
          className="title-input"
          placeholder="Add title"
          aria-label="Title"
          value={draft.title}
          onChange={(e) => set({ title: e.target.value })}
          data-autofocus
          maxLength={200}
        />

        <div className="field-row">
          <label className="field">
            <span>Calendar</span>
            <span className="select-with-dot">
              <span className="dot" style={{ background: calendar?.color }} />
              <select
                value={draft.calendarId}
                onChange={(e) => {
                  if (e.target.value !== NEW_CALENDAR) return set({ calendarId: e.target.value, payRateId: undefined });
                  void onNewCalendar?.().then((id) => id && set({ calendarId: id, payRateId: undefined }));
                }}
              >
                {calendars.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
                {onNewCalendar && <option value={NEW_CALENDAR}>+ New calendar…</option>}
              </select>
            </span>
          </label>
          <label className="checkbox">
            <input type="checkbox" checked={draft.allDay} onChange={(e) => setAllDay(e.target.checked)} />
            All day
          </label>
        </div>

        <div className="field-row when">
          <label className="field">
            <span>Starts</span>
            <input type="date" required value={startDate} onChange={(e) => e.target.value && setStart(combine(e.target.value, timeOf(draft.start)))} />
          </label>
          {!draft.allDay && (
            <label className="field">
              <span className="visually-hidden">Start time</span>
              <input type="time" step={300} required value={timeOf(draft.start)} onChange={(e) => e.target.value && setStart(combine(startDate, e.target.value))} />
            </label>
          )}
          <label className="field">
            <span>Ends</span>
            <input
              type="date"
              required
              min={startDate}
              value={endDateShown}
              onChange={(e) => {
                const v = e.target.value;
                if (!v) return;
                set({ end: draft.allDay ? combine(toDateKey(addDays(parseLocal(v), 1)), '00:00') : combine(v, timeOf(draft.end)) });
              }}
            />
          </label>
          {!draft.allDay && (
            <label className="field">
              <span className="visually-hidden">End time</span>
              <input type="time" step={300} required value={timeOf(draft.end)} onChange={(e) => e.target.value && set({ end: combine(dateOf(draft.end), e.target.value) })} />
            </label>
          )}
        </div>

        {!draft.allDay && presets.length > 0 && (
          <div className="chips" aria-label="Recent times">
            <span className="chips-label">Recent {calendar?.name} times:</span>
            {presets.map((p) => (
              <button type="button" key={`${p.start}-${p.end}`} className="chip" onClick={() => applyPreset(p)}>
                {formatTime(`2000-01-01T${p.start}`)} – {formatTime(`2000-01-01T${p.end}`)}
              </button>
            ))}
          </div>
        )}

        {!draft.allDay && (
          <div className="field-row">
            <label className="field inline attendance-field">
              <span>Where</span>
              <select value={draft.attendance ?? ''} onChange={(e) => set({ attendance: (e.target.value || undefined) as EventDraft['attendance'] })} aria-label="Remote or in person">
                <option value="">{calendar?.remote ? 'Remote' : 'In person'} (calendar default)</option>
                <option value="in-person">In person</option>
                <option value="remote">Remote</option>
              </select>
            </label>
          </div>
        )}

        {rate && !draft.allDay && (
          <div className="field-row pay-row">
            {rates.length > 1 ? (
              <label className="field grow">
                <span>Pay rate</span>
                <select value={rate.id} onChange={(e) => set({ payRateId: e.target.value === rates[0]!.id ? undefined : e.target.value })}>
                  {rates.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name || 'Unnamed rate'} · {describeRate(r)}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <span className="muted small">{describeRate(rate)}</span>
            )}
            {draft.end > draft.start && <span className="pay-estimate">≈ {usd(shiftPay(rate, draft.start, draft.end))} this shift</span>}
          </div>
        )}

        <div className="field-row">
          <label className="field grow">
            <span>Repeat</span>
            <select
              value={preset}
              onChange={(e) => {
                const p = e.target.value as Preset;
                setShowCustom(p === 'custom');
                if (p === 'custom') {
                  if (!draft.recurrence) set({ recurrence: ruleForPreset('custom', draft.start) });
                } else set({ recurrence: ruleForPreset(p, draft.start) });
              }}
            >
              <option value="none">Does not repeat</option>
              <option value="daily">Daily</option>
              <option value="weekly">Weekly on {WEEKDAY_NAMES[parseLocal(draft.start).getDay()]}</option>
              <option value="weekdays">Every weekday (Monday to Friday)</option>
              <option value="monthly">Monthly on day {parseLocal(draft.start).getDate()}</option>
              <option value="yearly">Annually on {parseLocal(draft.start).toLocaleDateString(undefined, { month: 'long', day: 'numeric' })}</option>
              <option value="custom">Custom…</option>
            </select>
          </label>
          <label className="field grow">
            <span>Reminder</span>
            <select value={draft.reminderMinutes ?? 'none'} onChange={(e) => set({ reminderMinutes: e.target.value === 'none' ? null : Number(e.target.value) })}>
              {REMINDER_OPTIONS.map((m) => (
                <option key={m ?? 'none'} value={m ?? 'none'}>
                  {reminderLabel(m)}
                </option>
              ))}
            </select>
          </label>
        </div>

        {showCustom && draft.recurrence && (
          <fieldset className="custom-repeat">
            <legend>Custom repeat</legend>
            <div className="field-row">
              <span>Repeat every</span>
              <input
                type="number"
                min={1}
                max={99}
                className="narrow"
                aria-label="Interval"
                value={draft.recurrence.interval}
                onChange={(e) => setRule({ interval: Math.max(1, Math.min(99, Number(e.target.value) || 1)) })}
              />
              <select
                aria-label="Unit"
                value={draft.recurrence.freq}
                onChange={(e) => {
                  const freq = e.target.value as Frequency;
                  setRule({ freq, byWeekday: freq === 'weekly' ? [parseLocal(draft.start).getDay()] : undefined });
                }}
              >
                <option value="daily">{draft.recurrence.interval === 1 ? 'day' : 'days'}</option>
                <option value="weekly">{draft.recurrence.interval === 1 ? 'week' : 'weeks'}</option>
                <option value="monthly">{draft.recurrence.interval === 1 ? 'month' : 'months'}</option>
                <option value="yearly">{draft.recurrence.interval === 1 ? 'year' : 'years'}</option>
              </select>
            </div>
            {draft.recurrence.freq === 'weekly' && (
              <div className="weekday-toggles" role="group" aria-label="Repeat on">
                {WEEKDAY_LETTERS.map((letter, i) => {
                  const days = draft.recurrence!.byWeekday ?? [parseLocal(draft.start).getDay()];
                  const on = days.includes(i);
                  return (
                    <button
                      type="button"
                      key={i}
                      className={`weekday${on ? ' on' : ''}`}
                      aria-pressed={on}
                      aria-label={WEEKDAY_NAMES[i]}
                      onClick={() => setRule({ byWeekday: on ? days.filter((d) => d !== i) : [...days, i].sort() })}
                    >
                      {letter}
                    </button>
                  );
                })}
              </div>
            )}
            <div className="radio-list">
              <span>Ends</span>
              <label>
                <input type="radio" name="ends" checked={draft.recurrence.end.type === 'never'} onChange={() => setRule({ end: { type: 'never' } })} />
                Never
              </label>
              <label>
                <input
                  type="radio"
                  name="ends"
                  checked={draft.recurrence.end.type === 'until'}
                  onChange={() => setRule({ end: { type: 'until', date: toDateKey(addDays(parseLocal(startDate), 90)) } })}
                />
                On
                <input
                  type="date"
                  min={startDate}
                  disabled={draft.recurrence.end.type !== 'until'}
                  value={draft.recurrence.end.type === 'until' ? draft.recurrence.end.date : ''}
                  onChange={(e) => e.target.value && setRule({ end: { type: 'until', date: e.target.value } })}
                />
              </label>
              <label>
                <input type="radio" name="ends" checked={draft.recurrence.end.type === 'count'} onChange={() => setRule({ end: { type: 'count', count: 10 } })} />
                After
                <input
                  type="number"
                  min={1}
                  max={999}
                  className="narrow"
                  disabled={draft.recurrence.end.type !== 'count'}
                  value={draft.recurrence.end.type === 'count' ? draft.recurrence.end.count : 10}
                  onChange={(e) => setRule({ end: { type: 'count', count: Math.max(1, Math.min(999, Number(e.target.value) || 1)) } })}
                />
                occurrences
              </label>
            </div>
            <p className="hint">{describeRecurrence(draft.recurrence, draft.start)}</p>
          </fieldset>
        )}

        <label className="field">
          <span>Location</span>
          <input value={draft.location ?? ''} onChange={(e) => set({ location: e.target.value })} placeholder="Add location" maxLength={300} />
        </label>
        <label className="field">
          <span>Notes</span>
          <textarea rows={3} value={draft.notes ?? ''} onChange={(e) => set({ notes: e.target.value })} placeholder="Add notes" maxLength={5000} />
        </label>

        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
      </form>
    </Modal>
  );
}
