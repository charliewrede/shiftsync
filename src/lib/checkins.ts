/**
 * Check-ins: user-scheduled nudges ("plan my week", "today's schedule",
 * "tomorrow's schedule") on any days, at any time, every 1–4 weeks.
 * Pure functions; the hook in `hooks/useReminders.ts` fires them while the
 * app is open, and `ics.ts` exports them as repeating calendar alarms.
 */
import type { AppState, CheckIn, CheckInKind } from './types';
import { addDays, formatDay, formatDuration, formatTime, minutesBetween, parseLocal, planningWeekStart, startOfWeek, timeToMinutes, toDateKey, uid } from './dates';
import { expandAll } from './recurrence';

export const CHECK_IN_KINDS: { kind: CheckInKind; label: string }[] = [
  { kind: 'plan', label: 'Plan my week' },
  { kind: 'today', label: 'Today’s schedule' },
  { kind: 'tomorrow', label: 'Tomorrow’s schedule' },
];

export const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const WEEKDAY_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function newCheckIn(overrides: Partial<CheckIn> = {}, today = new Date()): CheckIn {
  return { id: uid(), kind: 'today', days: [1, 2, 3, 4, 5], time: '08:00', everyWeeks: 1, startDate: toDateKey(today), enabled: true, ...overrides };
}

/** The default: plan the week every Sunday at 6 PM (what ShiftSync did before check-ins existed). */
export function defaultCheckIns(time = '18:00', enabled = true): CheckIn[] {
  return [{ id: 'sunday-planning', kind: 'plan', days: [0], time, everyWeeks: 1, startDate: '2026-01-04', enabled }];
}

const dayNumber = (d: Date) => Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000);

/** Whether a check-in is scheduled on this calendar day (ignores the time). */
export function isCheckInDay(c: CheckIn, date: Date, weekStartsOn: 0 | 1): boolean {
  if (!c.enabled || !c.days.includes(date.getDay())) return false;
  if (c.everyWeeks <= 1) return true;
  const weeks = Math.round((dayNumber(startOfWeek(date, weekStartsOn)) - dayNumber(startOfWeek(parseLocal(c.startDate), weekStartsOn))) / 7);
  return weeks >= 0 && weeks % c.everyWeeks === 0;
}

/** Check-ins whose time today has arrived. The caller remembers which already fired today. */
export function dueCheckIns(checkIns: CheckIn[], now: Date, weekStartsOn: 0 | 1): CheckIn[] {
  const minutes = now.getHours() * 60 + now.getMinutes();
  return checkIns.filter((c) => isCheckInDay(c, now, weekStartsOn) && minutes >= timeToMinutes(c.time));
}

/** The next time this check-in fires at or after `from`, or null if it never will. */
export function nextCheckIn(c: CheckIn, from: Date, weekStartsOn: 0 | 1): Date | null {
  if (!c.enabled || !c.days.length) return null;
  const start = parseLocal(c.startDate) > from ? parseLocal(c.startDate) : from;
  for (let i = 0; i <= 7 * Math.max(1, c.everyWeeks) + 7; i++) {
    const day = addDays(new Date(start.getFullYear(), start.getMonth(), start.getDate()), i);
    const [h, m] = c.time.split(':').map(Number);
    const at = new Date(day.getFullYear(), day.getMonth(), day.getDate(), h!, m!);
    if (at >= from && isCheckInDay(c, day, weekStartsOn)) return at;
  }
  return null;
}

/** "Every day", "Weekdays", "Sundays", "Mon, Wed & Fri", "every 2 weeks on Sunday"… plus the time. */
export function describeCheckIn(c: CheckIn): string {
  const days = [...c.days].sort();
  const key = days.join();
  const time = formatTime(`2000-01-01T${c.time}`);
  if (!days.length) return 'No days picked';
  let when: string;
  if (days.length === 7) when = 'Every day';
  else if (key === '1,2,3,4,5') when = 'Weekdays';
  else if (key === '0,6') when = 'Weekends';
  else if (days.length === 1) when = c.everyWeeks > 1 ? WEEKDAY_LONG[days[0]!]! : `${WEEKDAY_LONG[days[0]!]}s`;
  else {
    const names = days.map((d) => WEEKDAY_SHORT[d]!);
    when = `${names.slice(0, -1).join(', ')} & ${names[names.length - 1]}`;
  }
  const often = c.everyWeeks > 1 ? `Every ${c.everyWeeks} weeks · ${when}` : when;
  return `${often} at ${time}`;
}

export interface CheckInMessage {
  title: string;
  body: string;
  /** For schedule check-ins: the day summarized, `YYYY-MM-DD`. */
  date?: string;
}

/**
 * What a check-in says when it fires. Returns null for a "plan my week"
 * check-in when that week is already planned.
 */
export function checkInMessage(c: CheckIn, state: AppState, now: Date): CheckInMessage | null {
  if (c.kind === 'plan') {
    const week = planningWeekStart(now, state.settings.weekStartsOn);
    if (state.settings.lastPlannedWeek === toDateKey(week)) return null;
    return { title: 'Plan your week', body: `Add your shifts and fit in errands for the week of ${formatDay(week)}.` };
  }
  const day = addDays(new Date(now.getFullYear(), now.getMonth(), now.getDate()), c.kind === 'tomorrow' ? 1 : 0);
  return { title: c.kind === 'today' ? 'Today’s schedule' : 'Tomorrow’s schedule', body: agendaText(state, day), date: toDateKey(day) };
}

/** One-line summary of a day: hours of work, then the first few events. */
export function agendaText(state: AppState, day: Date, max = 4): string {
  const occ = expandAll(state.events, day, addDays(day, 1)).sort((a, b) => Number(b.allDay) - Number(a.allDay) || (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
  if (!occ.length) return 'Nothing on the calendar.';
  const jobs = new Set(state.calendars.filter((c) => c.kind === 'job').map((c) => c.id));
  const workMinutes = occ.filter((o) => !o.allDay && jobs.has(o.calendarId)).reduce((sum, o) => sum + minutesBetween(o.start, o.end), 0);
  const items = occ.slice(0, max).map((o) => (o.allDay ? `${o.title} (all day)` : `${formatTime(o.start)} ${o.title}`));
  const more = occ.length > max ? ` +${occ.length - max} more` : '';
  return `${workMinutes ? `${formatDuration(workMinutes)} of work · ` : ''}${items.join(', ')}${more}`;
}
