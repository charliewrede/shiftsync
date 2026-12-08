import { describe, expect, it } from 'vitest';
import { buildIcs, buildRRule, escapeText, foldLine } from '../ics';
import { defaultState } from '../storage';
import type { AppState } from '../types';
import { d, makeEvent } from './helpers';

const unfold = (ics: string) => ics.replace(/\r\n /g, '');

describe('text helpers', () => {
  it('escapes special characters', () => {
    expect(escapeText('Lunch, then; back\\home\nok')).toBe('Lunch\\, then\\; back\\\\home\\nok');
  });

  it('folds long lines at 75 octets without splitting characters', () => {
    const line = `DESCRIPTION:${'é'.repeat(100)}`;
    const folded = foldLine(line);
    for (const part of folded.split('\r\n')) expect(new TextEncoder().encode(part).length).toBeLessThanOrEqual(75);
    expect(folded.replace(/\r\n /g, '')).toBe(line);
  });
});

describe('buildRRule', () => {
  it('writes weekly rules with interval, days and floating UNTIL', () => {
    const ev = makeEvent({ recurrence: { freq: 'weekly', interval: 2, byWeekday: [5, 1], end: { type: 'until', date: '2027-03-01' } } });
    expect(buildRRule(ev)).toBe('RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,FR;WKST=SU;UNTIL=20270301T235959');
  });

  it('uses DATE-valued UNTIL for all-day events and COUNT when set', () => {
    expect(buildRRule(makeEvent({ allDay: true, recurrence: { freq: 'yearly', interval: 1, end: { type: 'until', date: '2030-01-01' } } }))).toBe('RRULE:FREQ=YEARLY;UNTIL=20300101');
    expect(buildRRule(makeEvent({ recurrence: { freq: 'monthly', interval: 1, end: { type: 'count', count: 6 } } }))).toBe('RRULE:FREQ=MONTHLY;COUNT=6');
  });
});

describe('buildIcs', () => {
  const state: AppState = {
    ...defaultState(),
    events: [
      makeEvent({
        id: 'abc', title: 'Morning shift', location: 'Main St, Suite 2', reminderMinutes: 30, sequence: 2,
        recurrence: { freq: 'weekly', interval: 1, byWeekday: [1], end: { type: 'never' } },
        exdates: ['2026-12-14T09:00'],
        updatedAt: '2026-12-05T00:00:00.000Z',
      }),
      makeEvent({ id: 'day', calendarId: 'personal', title: 'Day off', start: '2026-12-10T00:00', end: '2026-12-11T00:00', allDay: true, updatedAt: '2026-11-01T00:00:00.000Z' }),
    ],
  };

  it('produces a valid calendar with floating times, exdates and alarms', () => {
    const { ics, eventCount } = buildIcs(state, { now: d('2026-12-06T12:00') });
    const text = unfold(ics);
    expect(eventCount).toBe(2);
    expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(text).toContain('UID:abc@shiftsync');
    expect(text).toContain('SEQUENCE:2');
    expect(text).toContain('DTSTART:20261207T090000\r\n');
    expect(text).toContain('DTEND:20261207T170000\r\n');
    expect(text).toContain('SUMMARY:Job 1: Morning shift');
    expect(text).toContain('LOCATION:Main St\\, Suite 2');
    expect(text).toContain('EXDATE:20261214T090000');
    expect(text).toContain('TRIGGER:-PT30M');
    expect(text).toContain('DTSTART;VALUE=DATE:20261210');
    expect(text).toContain('DTEND;VALUE=DATE:20261211');
    expect((text.match(/BEGIN:VEVENT/g) ?? []).length).toBe(2);
    expect((text.match(/BEGIN:VALARM/g) ?? []).length).toBe(1);
  });

  it('can export only events changed since the last export', () => {
    const { ics, eventCount } = buildIcs(state, { changedSince: '2026-12-01T00:00:00.000Z' });
    expect(eventCount).toBe(1);
    expect(ics).not.toContain('Day off');
  });

  it('adds the default Sunday planning check-in, starting on the coming Sunday', () => {
    const text = unfold(buildIcs(state, { includeCheckIns: true, appUrl: 'https://example.com/shiftsync/', now: d('2026-12-09T12:00') }).ics);
    expect(text).toContain('UID:sunday-planning@shiftsync');
    expect(text).toContain('DTSTART:20261213T180000'); // Sun Dec 13, default 18:00
    expect(text).toContain('DTEND:20261213T181500');
    expect(text).toContain('RRULE:FREQ=WEEKLY;BYDAY=SU;WKST=MO');
    expect(text).toContain('TRIGGER:PT0M');
  });

  it('exports custom check-ins with intervals and skips disabled ones', () => {
    const custom = {
      ...state,
      settings: {
        ...state.settings,
        checkIns: [
          { id: 'am', kind: 'today' as const, days: [1, 3, 5], time: '07:30', everyWeeks: 1, startDate: '2026-12-01', enabled: true },
          { id: 'biweekly', kind: 'plan' as const, days: [0], time: '17:00', everyWeeks: 2, startDate: '2026-12-20', enabled: true },
          { id: 'off', kind: 'tomorrow' as const, days: [2], time: '21:00', everyWeeks: 1, startDate: '2026-12-01', enabled: false },
        ],
      },
    };
    const text = unfold(buildIcs(custom, { includeCheckIns: true, now: d('2026-12-09T12:00') }).ics);
    expect(text).toContain('UID:checkin-am@shiftsync');
    expect(text).toContain('DTSTART:20261211T073000'); // Wed 7:30 has passed, so Fri
    expect(text).toContain('RRULE:FREQ=WEEKLY;BYDAY=MO,WE,FR;WKST=MO');
    expect(text).toContain('SUMMARY:Check today’s schedule in ShiftSync');
    expect(text).toContain('DTSTART:20261220T170000'); // first "on" week starts at startDate
    expect(text).toContain('RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=SU;WKST=MO');
    expect(text).not.toContain('checkin-off');
  });
});
