/**
 * Small, dependency-free helpers for working with floating local date-time
 * strings (`YYYY-MM-DDTHH:mm`) and `YYYY-MM-DD` date keys.
 *
 * Everything here uses the device's local time zone via the `Date` local
 * getters/setters, never UTC, so arithmetic stays correct across DST.
 */

const pad = (n: number) => String(n).padStart(2, '0');

/** Parse `YYYY-MM-DDTHH:mm` (or `YYYY-MM-DD`) as a local Date. */
export function parseLocal(value: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(value);
  if (!m) throw new Error(`Invalid local date-time: ${value}`);
  const [, y, mo, d, h = '0', mi = '0'] = m;
  return new Date(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), 0, 0);
}

/** Format a Date as `YYYY-MM-DDTHH:mm` in local time. */
export function formatLocal(date: Date): string {
  return `${toDateKey(date)}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** Format a Date as `YYYY-MM-DD` in local time. */
export function toDateKey(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** `HH:mm` part of a local date-time string. */
export function timeOf(value: string): string {
  return value.slice(11, 16) || '00:00';
}

/** `YYYY-MM-DD` part of a local date-time string. */
export function dateOf(value: string): string {
  return value.slice(0, 10);
}

/** Combine `YYYY-MM-DD` and `HH:mm`. */
export function combine(dateKey: string, time: string): string {
  return `${dateKey}T${time}`;
}

export function addDays(date: Date, days: number): Date {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

export function addMinutes(date: Date, minutes: number): Date {
  // Wall-clock arithmetic: adjust the minutes field so DST jumps don't shift times.
  const d = new Date(date);
  d.setMinutes(d.getMinutes() + minutes);
  return d;
}

/** Whole minutes between two local date-time strings (b - a). */
export function minutesBetween(a: string, b: string): number {
  return Math.round((parseLocal(b).getTime() - parseLocal(a).getTime()) / 60000);
}

export function daysInMonth(year: number, monthIndex: number): number {
  return new Date(year, monthIndex + 1, 0).getDate();
}

/** Midnight at the start of the week containing `date`. */
export function startOfWeek(date: Date, weekStartsOn: 0 | 1): Date {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const diff = (d.getDay() - weekStartsOn + 7) % 7;
  return addDays(d, -diff);
}

/**
 * The week the Sunday planner should target. On the day before the week
 * starts (e.g. Sunday when weeks start Monday) or on the first day itself,
 * this is the upcoming/current week; otherwise the week after the current one.
 */
export function planningWeekStart(now: Date, weekStartsOn: 0 | 1): Date {
  const current = startOfWeek(now, weekStartsOn);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (today.getTime() === current.getTime()) return current;
  return addDays(current, 7);
}

export function isSameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

/** Parse `HH:mm` into minutes after midnight. */
export function timeToMinutes(time: string): number {
  const [h = '0', m = '0'] = time.split(':');
  return Number(h) * 60 + Number(m);
}

const timeFmt = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
const dayFmt = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' });

/** e.g. "9:00 AM" */
export function formatTime(value: string): string {
  return timeFmt.format(parseLocal(value));
}

/** e.g. "Mon, Dec 7" */
export function formatDay(value: string | Date): string {
  return dayFmt.format(typeof value === 'string' ? parseLocal(value) : value);
}

/** e.g. "1h 30m", "45m", "8h" */
export function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  if (h && m) return `${h}h ${m}m`;
  if (h) return `${h}h`;
  return `${m}m`;
}

export function uid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
