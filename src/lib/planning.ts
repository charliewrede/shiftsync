/**
 * Planning helpers: conflict detection, weekly totals, and free-time search
 * for auto-scheduling chores like laundry and groceries.
 */
import type { Calendar, ChoreTemplate, Occurrence, PayRate } from './types';
import { addDays, addMinutes, formatLocal, minutesBetween, parseLocal, timeToMinutes } from './dates';
import { rateFor, shiftPay, stipendPerMonth, stipendPerWeek } from './pay';

export interface Conflict {
  a: Occurrence;
  b: Occurrence;
  /** Minutes the two occurrences overlap. */
  overlapMinutes: number;
}

/** Whether an occurrence is remote: its own setting, else its calendar's default. */
export function isRemote(o: Pick<Occurrence, 'attendance'>, calendar: Calendar | undefined): boolean {
  return o.attendance ? o.attendance === 'remote' : calendar?.remote === true;
}

/**
 * Whether two overlapping occurrences are a real conflict:
 *  - two jobs always conflict, remote or not (you can't work both);
 *  - otherwise (a personal event is involved) they conflict only when both
 *    are in person. If either is remote, e.g. an online class, or the
 *    plumber visiting during a remote shift, the overlap is fine.
 */
export function isRealConflict(a: Occurrence, b: Occurrence, calendarsById: Map<string, Calendar>): boolean {
  const ca = calendarsById.get(a.calendarId);
  const cb = calendarsById.get(b.calendarId);
  if (ca?.kind === 'job' && cb?.kind === 'job') return true;
  return !isRemote(a, ca) && !isRemote(b, cb);
}

/**
 * Every pair of timed (non all-day) occurrences that overlap. Pass the
 * calendars to apply the remote-job rule (see `isRealConflict`).
 */
export function findConflicts(occurrences: Occurrence[], calendars: Calendar[] = []): Conflict[] {
  const byId = new Map(calendars.map((c) => [c.id, c]));
  const timed = occurrences.filter((o) => !o.allDay).sort((x, y) => (x.start < y.start ? -1 : x.start > y.start ? 1 : 0));
  const out: Conflict[] = [];
  for (let i = 0; i < timed.length; i++) {
    const a = timed[i]!;
    for (let j = i + 1; j < timed.length; j++) {
      const b = timed[j]!;
      if (b.start >= a.end) break; // sorted by start: nothing later can overlap `a`
      if (byId.size && !isRealConflict(a, b, byId)) continue;
      const end = a.end < b.end ? a.end : b.end;
      out.push({ a, b, overlapMinutes: minutesBetween(b.start, end) });
    }
  }
  return out;
}

/** Set of occurrence keys involved in any conflict, for highlighting. */
export function conflictKeys(conflicts: Conflict[]): Set<string> {
  const keys = new Set<string>();
  for (const c of conflicts) {
    keys.add(c.a.key);
    keys.add(c.b.key);
  }
  return keys;
}

export interface RateTotal {
  rate: PayRate;
  minutes: number;
  count: number;
  earnings: number;
}

export interface CalendarTotal {
  calendar: Calendar;
  minutes: number;
  count: number;
  /**
   * Estimated pay for the period: the sum of each shift at its own rate, or
   * for a stipend, the stipend prorated to the period's length.
   */
  earnings?: number;
  /** Per-rate breakdown (rate-based jobs only; rates with no shifts omitted). */
  byRate?: RateTotal[];
  /** Set for stipend jobs. */
  stipend?: { perMonth: number; perWeek: number };
}

/**
 * Scheduled time and estimated pay per calendar for the given occurrences
 * (all-day events excluded). `periodDays` is the length of the period the
 * occurrences cover, used to prorate stipends (default: one week).
 */
export function totalsByCalendar(occurrences: Occurrence[], calendars: Calendar[], periodDays = 7): CalendarTotal[] {
  return calendars.map((calendar) => {
    const mine = occurrences.filter((o) => o.calendarId === calendar.id && !o.allDay);
    const minutes = mine.reduce((sum, o) => sum + minutesBetween(o.start, o.end), 0);
    const total: CalendarTotal = { calendar, minutes, count: mine.length };
    const pay = calendar.kind === 'job' ? calendar.pay : undefined;
    if (pay?.type === 'stipend' && pay.amount > 0) {
      const perWeek = stipendPerWeek(pay);
      total.stipend = { perMonth: stipendPerMonth(pay), perWeek };
      total.earnings = (perWeek * periodDays) / 7;
    } else if (pay?.type === 'rates' && pay.rates.length > 0) {
      const byRate = new Map<string, RateTotal>();
      for (const o of mine) {
        const rate = rateFor(calendar, o.payRateId)!;
        const t = byRate.get(rate.id) ?? { rate, minutes: 0, count: 0, earnings: 0 };
        t.minutes += minutesBetween(o.start, o.end);
        t.count += 1;
        t.earnings += shiftPay(rate, o.start, o.end);
        byRate.set(rate.id, t);
      }
      // Keep the order the rates are listed in.
      total.byRate = pay.rates.map((r) => byRate.get(r.id)).filter((t): t is RateTotal => Boolean(t));
      total.earnings = total.byRate.reduce((sum, t) => sum + t.earnings, 0);
    }
    return total;
  });
}

interface Interval {
  start: number; // epoch ms
  end: number;
}

function mergeIntervals(list: Interval[]): Interval[] {
  const sorted = [...list].sort((a, b) => a.start - b.start);
  const out: Interval[] = [];
  for (const iv of sorted) {
    const last = out[out.length - 1];
    if (last && iv.start <= last.end) last.end = Math.max(last.end, iv.end);
    else out.push({ ...iv });
  }
  return out;
}

export interface SlotOptions {
  /** First day to search (time of day ignored). */
  fromDay: Date;
  /** Number of days to search. */
  days: number;
  durationMinutes: number;
  /** Daily window, `HH:mm`. */
  windowStart: string;
  windowEnd: string;
  /** Breathing room kept before and after busy time. */
  bufferMinutes: number;
  /** Never propose a slot starting before this moment (e.g. now). */
  notBefore?: Date;
  /** Snap proposed starts to this many minutes. Default 15. */
  stepMinutes?: number;
}

const ceilTo = (ms: number, stepMin: number) => {
  const step = stepMin * 60000;
  const d = new Date(ms);
  // Snap relative to local midnight so 15-minute steps land on :00/:15/:30/:45.
  const midnight = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  return midnight + Math.ceil((ms - midnight) / step) * step;
};

/** Free gaps per day as [start, end) in epoch ms, honoring window, buffer and notBefore. */
function freeGapsForDay(day: Date, busy: Interval[], opts: SlotOptions): Interval[] {
  const base = new Date(day.getFullYear(), day.getMonth(), day.getDate());
  const winStart = addMinutes(base, timeToMinutes(opts.windowStart)).getTime();
  const winEnd = addMinutes(base, timeToMinutes(opts.windowEnd)).getTime();
  let cursor = Math.max(winStart, opts.notBefore?.getTime() ?? -Infinity);
  const gaps: Interval[] = [];
  for (const b of busy) {
    if (b.end <= cursor) continue;
    if (b.start >= winEnd) break;
    if (b.start > cursor) gaps.push({ start: cursor, end: Math.min(b.start, winEnd) });
    cursor = Math.max(cursor, b.end);
  }
  if (cursor < winEnd) gaps.push({ start: cursor, end: winEnd });
  return gaps;
}

function toBusy(occurrences: Occurrence[], bufferMinutes: number): Interval[] {
  const buf = bufferMinutes * 60000;
  return mergeIntervals(
    occurrences
      .filter((o) => !o.allDay)
      .map((o) => ({ start: parseLocal(o.start).getTime() - buf, end: parseLocal(o.end).getTime() + buf })),
  );
}

/** Earliest free slot of the requested length, or `null` if none fits. */
export function findFreeSlot(occurrences: Occurrence[], opts: SlotOptions, preferDays?: (day: Date) => boolean): { start: string; end: string } | null {
  const busy = toBusy(occurrences, opts.bufferMinutes);
  const step = opts.stepMinutes ?? 15;
  const passes = preferDays ? [preferDays, () => true] : [() => true];
  for (const allowDay of passes) {
    for (let i = 0; i < opts.days; i++) {
      const day = addDays(opts.fromDay, i);
      if (!allowDay(day)) continue;
      for (const gap of freeGapsForDay(day, busy, opts)) {
        const start = ceilTo(gap.start, step);
        const end = start + opts.durationMinutes * 60000;
        if (end <= gap.end) return { start: formatLocal(new Date(start)), end: formatLocal(new Date(end)) };
      }
    }
  }
  return null;
}

export interface ChoreProposal {
  template: ChoreTemplate;
  start: string | null;
  end: string | null;
}

/**
 * Place each chore in the earliest free slot of the week, spreading them so
 * each day gets at most one chore before any day gets a second.
 */
export function autoScheduleChores(
  chores: ChoreTemplate[],
  existing: Occurrence[],
  weekStart: Date,
  settings: { windowStart: string; windowEnd: string; bufferMinutes: number },
  now: Date,
): ChoreProposal[] {
  const placed: Occurrence[] = [];
  const usedDays = new Set<string>();
  return chores.map((template) => {
    const slot = findFreeSlot(
      [...existing, ...placed],
      {
        fromDay: weekStart,
        days: 7,
        durationMinutes: template.durationMinutes,
        windowStart: settings.windowStart,
        windowEnd: settings.windowEnd,
        bufferMinutes: settings.bufferMinutes,
        notBefore: now,
      },
      (day) => !usedDays.has(day.toDateString()),
    );
    if (!slot) return { template, start: null, end: null };
    usedDays.add(parseLocal(slot.start).toDateString());
    placed.push({ key: `chore::${template.id}`, eventId: template.id, calendarId: '', title: template.title, start: slot.start, end: slot.end, allDay: false, isRecurring: false });
    return { template, ...slot };
  });
}

export interface TimePreset {
  start: string; // HH:mm
  end: string; // HH:mm
  count: number;
}

/**
 * The most frequently used start/end times for a calendar, so entering a
 * typical shift is one tap ("9:00 AM – 5:00 PM").
 */
export function commonTimes(events: { calendarId: string; allDay: boolean; start: string; end: string; updatedAt: string }[], calendarId: string, limit = 4): TimePreset[] {
  const counts = new Map<string, TimePreset & { latest: string }>();
  for (const e of events) {
    if (e.calendarId !== calendarId || e.allDay) continue;
    const start = e.start.slice(11, 16);
    const end = e.end.slice(11, 16);
    const key = `${start}-${end}`;
    const prev = counts.get(key);
    if (prev) {
      prev.count++;
      if (e.updatedAt > prev.latest) prev.latest = e.updatedAt;
    } else counts.set(key, { start, end, count: 1, latest: e.updatedAt });
  }
  return [...counts.values()]
    .sort((a, b) => b.count - a.count || (a.latest < b.latest ? 1 : -1))
    .slice(0, limit)
    .map(({ start, end, count }) => ({ start, end, count }));
}
