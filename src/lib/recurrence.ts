/**
 * Recurrence expansion: turns an event (possibly repeating) into concrete
 * occurrences within a time range.
 *
 * Semantics follow RFC 5545 (iCalendar) so the exported RRULEs behave
 * identically in Apple/Google/Outlook calendars:
 *  - COUNT counts generated occurrences *before* EXDATEs are removed.
 *  - UNTIL is inclusive (we store it as a date; any occurrence on that day counts).
 *  - Monthly rules on the 29th–31st skip months that don't have that day.
 *  - Yearly rules on Feb 29 only occur in leap years.
 *  - Weekly rules with an interval > 1 use Sunday as the week start (WKST=SU).
 */
import type { CalEvent, Occurrence, Recurrence } from './types';
import { addDays, dateOf, daysInMonth, formatLocal, parseLocal, startOfWeek, toDateKey } from './dates';

/** Hard stop so a malformed rule can never hang the UI. */
const MAX_ITERATIONS = 50_000;

/**
 * Yields every occurrence start of a series in chronological order, honoring
 * COUNT and UNTIL (but not EXDATE). Stops once `stopAt` is reached.
 */
export function* occurrenceStarts(event: Pick<CalEvent, 'start' | 'recurrence'>, stopAt?: Date): Generator<Date> {
  const first = parseLocal(event.start);
  const rule = event.recurrence;
  if (!rule) {
    if (!stopAt || first < stopAt) yield first;
    return;
  }

  const interval = Math.max(1, Math.floor(rule.interval || 1));
  const until = rule.end.type === 'until' ? rule.end.date : undefined;
  const maxCount = rule.end.type === 'count' ? Math.max(1, rule.end.count) : Infinity;
  const hours = first.getHours();
  const minutes = first.getMinutes();
  let produced = 0;

  const accept = (d: Date): 'yield' | 'stop' => {
    if (until && toDateKey(d) > until) return 'stop';
    if (stopAt && d >= stopAt) return 'stop';
    return 'yield';
  };

  const at = (y: number, m: number, day: number) => new Date(y, m, day, hours, minutes, 0, 0);

  for (let i = 0; i < MAX_ITERATIONS && produced < maxCount; i++) {
    let candidates: Date[] = [];
    switch (rule.freq) {
      case 'daily': {
        const d = addDays(first, i * interval);
        candidates = [at(d.getFullYear(), d.getMonth(), d.getDate())];
        break;
      }
      case 'weekly': {
        const days = normalizeWeekdays(rule, first);
        const weekStart = addDays(startOfWeek(first, 0), i * 7 * interval);
        candidates = days
          .map((wd) => addDays(weekStart, wd))
          .map((d) => at(d.getFullYear(), d.getMonth(), d.getDate()))
          .filter((d) => d >= first);
        break;
      }
      case 'monthly': {
        const totalMonths = first.getMonth() + i * interval;
        const y = first.getFullYear() + Math.floor(totalMonths / 12);
        const m = totalMonths % 12;
        if (first.getDate() <= daysInMonth(y, m)) candidates = [at(y, m, first.getDate())];
        break;
      }
      case 'yearly': {
        const y = first.getFullYear() + i * interval;
        if (first.getDate() <= daysInMonth(y, first.getMonth())) {
          candidates = [at(y, first.getMonth(), first.getDate())];
        }
        break;
      }
    }

    for (const c of candidates) {
      if (accept(c) === 'stop') return;
      yield c;
      produced++;
      if (produced >= maxCount) return;
    }
  }
}

function normalizeWeekdays(rule: Recurrence, first: Date): number[] {
  const days = rule.byWeekday && rule.byWeekday.length > 0 ? rule.byWeekday : [first.getDay()];
  return [...new Set(days)].filter((d) => d >= 0 && d <= 6).sort((a, b) => a - b);
}

/** Length of an event, used to compute each occurrence's end. */
function durationOf(event: CalEvent) {
  const s = parseLocal(event.start);
  const e = parseLocal(event.end);
  if (event.allDay) {
    // Count calendar days so DST transitions never produce 23h/25h "days".
    const days = Math.max(1, Math.round((Date.UTC(e.getFullYear(), e.getMonth(), e.getDate()) - Date.UTC(s.getFullYear(), s.getMonth(), s.getDate())) / 86_400_000));
    return { days, minutes: 0 };
  }
  return { days: 0, minutes: Math.max(0, Math.round((e.getTime() - s.getTime()) / 60000)) };
}

/**
 * Concrete occurrences of `event` that overlap `[rangeStart, rangeEnd)`.
 * EXDATEs are excluded.
 */
export function expandEvent(event: CalEvent, rangeStart: Date, rangeEnd: Date): Occurrence[] {
  const { days, minutes } = durationOf(event);
  const exdates = new Set(event.exdates ?? []);
  const out: Occurrence[] = [];
  for (const start of occurrenceStarts(event, rangeEnd)) {
    const end = new Date(start);
    if (days) end.setDate(end.getDate() + days);
    else end.setMinutes(end.getMinutes() + minutes);
    if (end <= rangeStart && start < rangeStart) continue;
    const startStr = formatLocal(start);
    if (exdates.has(startStr)) continue;
    out.push({
      key: `${event.id}::${startStr}`,
      eventId: event.id,
      calendarId: event.calendarId,
      title: event.title,
      start: startStr,
      end: formatLocal(end),
      allDay: event.allDay,
      isRecurring: Boolean(event.recurrence),
      ...(event.payRateId ? { payRateId: event.payRateId } : {}),
      ...(event.attendance ? { attendance: event.attendance } : {}),
    });
  }
  return out;
}

/** Expand many events, sorted by start time. */
export function expandAll(events: CalEvent[], rangeStart: Date, rangeEnd: Date): Occurrence[] {
  return events
    .flatMap((e) => expandEvent(e, rangeStart, rangeEnd))
    .sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : a.title.localeCompare(b.title)));
}

/** Number of series occurrences (including EXDATEs) strictly before `occurrenceStart`. */
export function countBefore(event: CalEvent, occurrenceStart: string): number {
  let n = 0;
  for (const _ of occurrenceStarts(event, parseLocal(occurrenceStart))) n++;
  return n;
}

/** Remove a single occurrence from a series ("Delete this event"). */
export function withExdate(event: CalEvent, occurrenceStart: string): CalEvent {
  const exdates = new Set(event.exdates ?? []);
  exdates.add(occurrenceStart);
  return { ...event, exdates: [...exdates].sort() };
}

/**
 * End a series just before `occurrenceStart` ("Delete this and following").
 * Returns `null` if nothing would remain (the occurrence was the first one).
 */
export function truncateBefore(event: CalEvent, occurrenceStart: string): CalEvent | null {
  if (!event.recurrence) return null;
  const before = countBefore(event, occurrenceStart);
  if (before === 0) return null;
  const end: Recurrence['end'] =
    event.recurrence.end.type === 'count'
      ? { type: 'count', count: before }
      : { type: 'until', date: toDateKey(addDays(parseLocal(dateOf(occurrenceStart)), -1)) };
  const exdates = (event.exdates ?? []).filter((x) => x < occurrenceStart);
  return { ...event, recurrence: { ...event.recurrence, end }, exdates };
}

/**
 * For "this and following" edits: the end condition the new (second) series
 * should inherit so the combined series keeps the same total length.
 */
export function remainingEnd(event: CalEvent, occurrenceStart: string): Recurrence['end'] {
  const end = event.recurrence?.end ?? { type: 'never' };
  if (end.type !== 'count') return end;
  return { type: 'count', count: Math.max(1, end.count - countBefore(event, occurrenceStart)) };
}

const WEEKDAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const UNIT_PLURAL: Record<Recurrence['freq'], string> = {
  daily: 'days',
  weekly: 'weeks',
  monthly: 'months',
  yearly: 'years',
};

/** Human summary, e.g. "Every 2 weeks on Mon, Wed · 10 times". */
export function describeRecurrence(rule: Recurrence | undefined, start: string): string {
  if (!rule) return 'Does not repeat';
  const n = Math.max(1, rule.interval);
  let text = n === 1 ? capitalize(rule.freq) : `Every ${n} ${UNIT_PLURAL[rule.freq]}`;
  if (rule.freq === 'weekly') {
    const days = normalizeWeekdays(rule, parseLocal(start));
    text += ` on ${days.map((d) => WEEKDAY_NAMES[d]).join(', ')}`;
  } else if (rule.freq === 'monthly') {
    text += ` on day ${parseLocal(start).getDate()}`;
  }
  if (rule.end.type === 'until') {
    text += ` · until ${parseLocal(rule.end.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}`;
  } else if (rule.end.type === 'count') {
    text += ` · ${rule.end.count} time${rule.end.count === 1 ? '' : 's'}`;
  }
  return text;
}

function capitalize(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
