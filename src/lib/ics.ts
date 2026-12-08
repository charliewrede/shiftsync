/**
 * iCalendar (RFC 5545) export.
 *
 * The generated `.ics` file can be opened on an iPhone (Safari → "Add All"),
 * in Apple Calendar on a Mac, Google Calendar, or Outlook. Each event carries
 * its reminder as a VALARM, so the phone itself delivers notifications even
 * when ShiftSync is closed.
 *
 * Times are written as *floating* local times (no `Z`, no TZID), matching how
 * ShiftSync stores them: a 9:00 shift is 9:00 wherever the phone is, and
 * repeating shifts don't drift by an hour when daylight saving changes.
 */
import type { AppState, CalEvent, Calendar, CheckIn } from './types';
import { addMinutes, dateOf, formatLocal, parseLocal, timeOf } from './dates';
import { nextCheckIn } from './checkins';

const DAY_CODES = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];

/** Escape TEXT values per RFC 5545 §3.3.11. */
export function escapeText(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

/** Fold a content line to at most 75 octets per physical line (RFC 5545 §3.1). */
export function foldLine(line: string): string {
  const encoder = new TextEncoder();
  if (encoder.encode(line).length <= 75) return line;
  const parts: string[] = [];
  let current = '';
  let currentBytes = 0;
  for (const ch of line) {
    const bytes = encoder.encode(ch).length;
    // Continuation lines start with a space, which counts toward the 75.
    const limit = parts.length === 0 ? 75 : 74;
    if (currentBytes + bytes > limit) {
      parts.push(current);
      current = '';
      currentBytes = 0;
    }
    current += ch;
    currentBytes += bytes;
  }
  parts.push(current);
  return parts.join('\r\n ');
}

/** `2026-12-07T09:00` → `20261207T090000` */
const icsDateTime = (local: string) => `${dateOf(local).replace(/-/g, '')}T${timeOf(local).replace(':', '')}00`;
/** `2026-12-07` → `20261207` */
const icsDate = (dateKey: string) => dateKey.replace(/-/g, '');

function utcStamp(date: Date): string {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

export function buildRRule(event: CalEvent): string | null {
  const rule = event.recurrence;
  if (!rule) return null;
  const parts = [`FREQ=${rule.freq.toUpperCase()}`];
  if (rule.interval > 1) parts.push(`INTERVAL=${rule.interval}`);
  if (rule.freq === 'weekly') {
    const days = rule.byWeekday && rule.byWeekday.length ? rule.byWeekday : [parseLocal(event.start).getDay()];
    parts.push(`BYDAY=${[...new Set(days)].sort().map((d) => DAY_CODES[d]).join(',')}`);
    parts.push('WKST=SU');
  }
  if (rule.end.type === 'count') parts.push(`COUNT=${rule.end.count}`);
  if (rule.end.type === 'until') {
    // UNTIL must match DTSTART's value type: DATE for all-day, floating DATE-TIME otherwise.
    parts.push(`UNTIL=${event.allDay ? icsDate(rule.end.date) : `${icsDate(rule.end.date)}T235959`}`);
  }
  return `RRULE:${parts.join(';')}`;
}

function alarmLines(minutesBefore: number, description: string): string[] {
  const trigger = minutesBefore === 0 ? 'PT0M' : minutesBefore % 1440 === 0 ? `-P${minutesBefore / 1440}D` : `-PT${minutesBefore}M`;
  return ['BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${escapeText(description)}`, `TRIGGER:${trigger}`, 'END:VALARM'];
}

function eventLines(event: CalEvent, calendar: Calendar | undefined, stamp: string): string[] {
  const summary = calendar && !event.title.toLowerCase().includes(calendar.name.toLowerCase()) ? `${calendar.name}: ${event.title}` : event.title;
  const lines = ['BEGIN:VEVENT', `UID:${event.id}@shiftsync`, `DTSTAMP:${stamp}`, `SEQUENCE:${event.sequence}`];
  if (event.allDay) {
    lines.push(`DTSTART;VALUE=DATE:${icsDate(dateOf(event.start))}`);
    lines.push(`DTEND;VALUE=DATE:${icsDate(dateOf(event.end))}`);
  } else {
    lines.push(`DTSTART:${icsDateTime(event.start)}`);
    lines.push(`DTEND:${icsDateTime(event.end)}`);
  }
  lines.push(`SUMMARY:${escapeText(summary)}`);
  if (event.location) lines.push(`LOCATION:${escapeText(event.location)}`);
  if (event.notes) lines.push(`DESCRIPTION:${escapeText(event.notes)}`);
  if (calendar) lines.push(`CATEGORIES:${escapeText(calendar.name)}`);
  const rrule = buildRRule(event);
  if (rrule) {
    lines.push(rrule);
    for (const ex of event.exdates ?? []) {
      lines.push(event.allDay ? `EXDATE;VALUE=DATE:${icsDate(dateOf(ex))}` : `EXDATE:${icsDateTime(ex)}`);
    }
  }
  if (event.reminderMinutes !== null && event.reminderMinutes >= 0) lines.push(...alarmLines(event.reminderMinutes, summary));
  lines.push('END:VEVENT');
  return lines;
}

const ICS_DAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];

const CHECK_IN_TEXT: Record<CheckIn['kind'], { summary: string; description: string }> = {
  plan: { summary: 'Plan your week in ShiftSync', description: 'Open ShiftSync and plan your week: add shifts for each job, then let it fit in laundry, groceries and other errands.' },
  today: { summary: 'Check today’s schedule in ShiftSync', description: 'Open ShiftSync to see what’s on today.' },
  tomorrow: { summary: 'Check tomorrow’s schedule in ShiftSync', description: 'Open ShiftSync to see what’s on tomorrow.' },
};

/** A repeating calendar event whose alarm is the check-in. */
function checkInLines(c: CheckIn, weekStartsOn: 0 | 1, appUrl: string | undefined, now: Date, stamp: string): string[] {
  const first = nextCheckIn(c, now, weekStartsOn);
  if (!first) return [];
  const start = formatLocal(first);
  const end = formatLocal(addMinutes(first, 15));
  const text = CHECK_IN_TEXT[c.kind];
  const rule = [`FREQ=WEEKLY`, ...(c.everyWeeks > 1 ? [`INTERVAL=${c.everyWeeks}`] : []), `BYDAY=${[...c.days].sort().map((d) => ICS_DAYS[d]).join(',')}`, `WKST=${weekStartsOn === 0 ? 'SU' : 'MO'}`];
  return [
    'BEGIN:VEVENT',
    // Keep the UID the old Sunday prompt used, so re-exporting it updates instead of duplicating.
    `UID:${c.id === 'sunday-planning' ? 'sunday-planning' : `checkin-${c.id}`}@shiftsync`,
    `DTSTAMP:${stamp}`,
    'SEQUENCE:0',
    `DTSTART:${icsDateTime(start)}`,
    `DTEND:${icsDateTime(end)}`,
    `SUMMARY:${escapeText(text.summary)}`,
    `DESCRIPTION:${escapeText(`${text.description}${appUrl ? `\n${appUrl}` : ''}`)}`,
    ...(appUrl ? [`URL:${appUrl}`] : []),
    `RRULE:${rule.join(';')}`,
    ...alarmLines(0, text.summary),
    'END:VEVENT',
  ];
}

export interface ExportOptions {
  /** Only include events changed after this ISO timestamp. */
  changedSince?: string;
  /** Limit to these calendars. Default: all calendars. */
  calendarIds?: string[];
  /** Add the enabled check-ins as repeating events with alarms. */
  includeCheckIns?: boolean;
  /** Link included in check-in events. */
  appUrl?: string;
  now?: Date;
}

export function buildIcs(state: AppState, options: ExportOptions = {}): { ics: string; eventCount: number } {
  const now = options.now ?? new Date();
  const stamp = utcStamp(now);
  const calendarsById = new Map(state.calendars.map((c) => [c.id, c]));
  const events = state.events.filter(
    (e) =>
      (!options.calendarIds || options.calendarIds.includes(e.calendarId)) &&
      (!options.changedSince || e.updatedAt > options.changedSince),
  );
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//ShiftSync//ShiftSync 1.0//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:ShiftSync'];
  for (const event of events) lines.push(...eventLines(event, calendarsById.get(event.calendarId), stamp));
  if (options.includeCheckIns) for (const c of state.settings.checkIns) lines.push(...checkInLines(c, state.settings.weekStartsOn, options.appUrl, now, stamp));
  lines.push('END:VCALENDAR');
  return { ics: lines.map(foldLine).join('\r\n') + '\r\n', eventCount: events.length };
}

/** Trigger a browser download (on iPhone Safari this offers "Add to Calendar"). */
export function downloadIcs(ics: string, filename: string): void {
  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

