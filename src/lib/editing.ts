/**
 * Pure functions for creating, editing and deleting events, including the
 * Google Calendar–style choice for repeating events:
 *   "This event" · "This and following events" · "All events".
 */
import type { Attendance, CalEvent, Recurrence } from './types';
import { addDays, dateOf, formatLocal, parseLocal, timeOf, timeToMinutes, uid } from './dates';
import { remainingEnd, truncateBefore, withExdate } from './recurrence';

export type Scope = 'this' | 'following' | 'all';

/** The editable fields of an event, as produced by the editor form. */
export interface EventDraft {
  calendarId: string;
  title: string;
  start: string;
  end: string;
  allDay: boolean;
  location?: string;
  notes?: string;
  reminderMinutes: number | null;
  payRateId?: string;
  attendance?: Attendance;
  recurrence?: Recurrence;
}

export function draftFromEvent(event: CalEvent, occurrence?: { start: string; end: string }): EventDraft {
  return {
    calendarId: event.calendarId,
    title: event.title,
    start: occurrence?.start ?? event.start,
    end: occurrence?.end ?? event.end,
    allDay: event.allDay,
    location: event.location,
    notes: event.notes,
    reminderMinutes: event.reminderMinutes,
    payRateId: event.payRateId,
    attendance: event.attendance,
    recurrence: event.recurrence ? structuredClone(event.recurrence) : undefined,
  };
}

function clean(draft: EventDraft): EventDraft {
  const out: EventDraft = { ...draft, title: draft.title.trim() || '(No title)' };
  if (!out.location?.trim()) delete out.location;
  if (!out.notes?.trim()) delete out.notes;
  if (!out.payRateId) delete out.payRateId;
  if (!out.attendance) delete out.attendance;
  if (!out.recurrence) delete out.recurrence;
  if (out.end < out.start) out.end = out.start;
  return out;
}

export function createEvent(draft: EventDraft, now = new Date().toISOString(), id = uid()): CalEvent {
  return { ...clean(draft), id, sequence: 0, createdAt: now, updatedAt: now };
}

/** Calendar-day difference between two `YYYY-MM-DD…` values (b - a). */
function dayDiff(a: string, b: string): number {
  const da = parseLocal(dateOf(a));
  const db = parseLocal(dateOf(b));
  return Math.round((Date.UTC(db.getFullYear(), db.getMonth(), db.getDate()) - Date.UTC(da.getFullYear(), da.getMonth(), da.getDate())) / 86_400_000);
}

/**
 * Apply the wall-clock move from `from` → `to` (days + time of day) to
 * `value`. Used to shift a whole series when one occurrence is moved.
 */
export function shiftWallClock(value: string, from: string, to: string): string {
  const days = dayDiff(from, to);
  const minutes = timeToMinutes(timeOf(to)) - timeToMinutes(timeOf(from));
  const d = addDays(parseLocal(value), days);
  d.setMinutes(d.getMinutes() + minutes);
  return formatLocal(d);
}

/** Shift weekly BYDAY values when an occurrence moves to a different day. */
export function shiftWeekdays(rule: Recurrence | undefined, from: string, to: string): Recurrence | undefined {
  if (!rule || rule.freq !== 'weekly' || !rule.byWeekday?.length) return rule;
  const days = dayDiff(from, to);
  if (days % 7 === 0) return rule;
  return { ...rule, byWeekday: rule.byWeekday.map((d) => (((d + days) % 7) + 7) % 7).sort((a, b) => a - b) };
}

/**
 * Apply an edit. `occurrenceStart` identifies which occurrence of a repeating
 * event the user opened (ignored for one-off events). Returns a new array.
 */
export function applyEdit(
  events: CalEvent[],
  eventId: string,
  occurrenceStart: string | null,
  rawDraft: EventDraft,
  scope: Scope,
  now = new Date().toISOString(),
  newId: () => string = uid,
): CalEvent[] {
  const original = events.find((e) => e.id === eventId);
  if (!original) return events;
  const draft = clean(rawDraft);
  const bump = (e: CalEvent): CalEvent => ({ ...e, sequence: e.sequence + 1, updatedAt: now });
  const others = events.filter((e) => e.id !== eventId);
  const occ = occurrenceStart ?? original.start;

  // One-off events, or edits that apply to the whole series.
  if (!original.recurrence || scope === 'all') {
    if (!original.recurrence) {
      return [...others, bump({ ...original, ...draft, recurrence: draft.recurrence, location: draft.location, notes: draft.notes, payRateId: draft.payRateId, attendance: draft.attendance })];
    }
    // Shift the series by however far the opened occurrence moved.
    const start = shiftWallClock(original.start, occ, draft.start);
    // Keep the duration the user chose (in wall-clock days + time of day).
    const end = shiftWallClock(start, draft.start, draft.end);
    const exdates = draft.recurrence ? (original.exdates ?? []).map((x) => shiftWallClock(x, occ, draft.start)) : undefined;
    const updated: CalEvent = bump({ ...original, ...draft, start, end, location: draft.location, notes: draft.notes, payRateId: draft.payRateId, attendance: draft.attendance, recurrence: draft.recurrence, exdates });
    if (!updated.exdates?.length) delete updated.exdates;
    return [...others, updated];
  }

  if (scope === 'this') {
    const series = bump(withExdate(original, occ));
    const single = createEvent({ ...draft, recurrence: undefined }, now, newId());
    return [...others, series, single];
  }

  // scope === 'following'
  const truncated = truncateBefore(original, occ);
  if (!truncated) return applyEdit(events, eventId, occurrenceStart, rawDraft, 'all', now, newId);
  let recurrence = draft.recurrence;
  if (recurrence && original.recurrence.end.type === 'count' && JSON.stringify(recurrence.end) === JSON.stringify(original.recurrence.end)) {
    recurrence = { ...recurrence, end: remainingEnd(original, occ) };
  }
  const carried = (original.exdates ?? []).filter((x) => x > occ).map((x) => shiftWallClock(x, occ, draft.start));
  const next = createEvent({ ...draft, recurrence }, now, newId());
  if (recurrence && carried.length) next.exdates = carried;
  return [...others, bump(truncated), next];
}

export function applyDelete(events: CalEvent[], eventId: string, occurrenceStart: string | null, scope: Scope, now = new Date().toISOString()): CalEvent[] {
  const original = events.find((e) => e.id === eventId);
  if (!original) return events;
  const others = events.filter((e) => e.id !== eventId);
  if (!original.recurrence || scope === 'all' || !occurrenceStart) return others;
  const updated = scope === 'this' ? withExdate(original, occurrenceStart) : truncateBefore(original, occurrenceStart);
  if (!updated) return others;
  return [...others, { ...updated, sequence: original.sequence + 1, updatedAt: now }];
}

/**
 * Draft for a drag-and-drop move/resize of one occurrence: same fields,
 * new times, and weekly weekdays shifted along with the move.
 */
export function draftForMove(event: CalEvent, occurrenceStart: string, newStart: string, newEnd: string, allDay: boolean): EventDraft {
  return {
    ...draftFromEvent(event),
    start: newStart,
    end: newEnd,
    allDay,
    recurrence: shiftWeekdays(event.recurrence, occurrenceStart, newStart),
  };
}
