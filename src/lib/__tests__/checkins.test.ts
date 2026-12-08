import { describe, expect, it } from 'vitest';
import { agendaText, checkInMessage, describeCheckIn, dueCheckIns, isCheckInDay, newCheckIn, nextCheckIn } from '../checkins';
import { defaultState, normalizeState } from '../storage';
import type { CheckIn } from '../types';
import { d, makeEvent } from './helpers';

const ci = (o: Partial<CheckIn>): CheckIn => ({ id: 'x', kind: 'today', days: [1, 2, 3, 4, 5], time: '08:00', everyWeeks: 1, startDate: '2026-12-01', enabled: true, ...o });

describe('check-in schedule', () => {
  it('fires on the chosen days, after the chosen time', () => {
    const c = ci({ days: [1, 3, 5], time: '07:30' });
    expect(isCheckInDay(c, d('2026-12-07'), 1)).toBe(true); // Mon
    expect(isCheckInDay(c, d('2026-12-08'), 1)).toBe(false); // Tue
    expect(dueCheckIns([c], d('2026-12-09T07:29'), 1)).toHaveLength(0);
    expect(dueCheckIns([c], d('2026-12-09T07:30'), 1)).toHaveLength(1);
    expect(dueCheckIns([{ ...c, enabled: false }], d('2026-12-09T09:00'), 1)).toHaveLength(0);
  });

  it('supports every N weeks, counted from the start date’s week', () => {
    const c = ci({ days: [0], everyWeeks: 2, startDate: '2026-12-06' }); // Sun Dec 6 (week of Mon Nov 30)
    expect(isCheckInDay(c, d('2026-12-06'), 1)).toBe(true);
    expect(isCheckInDay(c, d('2026-12-13'), 1)).toBe(false);
    expect(isCheckInDay(c, d('2026-12-20'), 1)).toBe(true);
    expect(isCheckInDay(c, d('2026-11-22'), 1)).toBe(false); // before the start
    const monthly = ci({ days: [0], everyWeeks: 4, startDate: '2026-12-06' });
    expect(isCheckInDay(monthly, d('2027-01-03'), 1)).toBe(true);
    expect(isCheckInDay(monthly, d('2026-12-27'), 1)).toBe(false);
  });

  it('finds the next time it fires', () => {
    const c = ci({ days: [0], time: '18:00', everyWeeks: 2, startDate: '2026-12-06' });
    expect(nextCheckIn(c, d('2026-12-06T18:30'), 1)).toEqual(d('2026-12-20T18:00'));
    expect(nextCheckIn(ci({ days: [] }), d('2026-12-06T18:30'), 1)).toBeNull();
    expect(nextCheckIn(ci({ enabled: false }), d('2026-12-06T18:30'), 1)).toBeNull();
  });

  it('describes itself in words', () => {
    expect(describeCheckIn(ci({ days: [0, 1, 2, 3, 4, 5, 6], time: '08:00' }))).toBe('Every day at 8:00 AM');
    expect(describeCheckIn(ci({}))).toBe('Weekdays at 8:00 AM');
    expect(describeCheckIn(ci({ days: [0], time: '18:00' }))).toBe('Sundays at 6:00 PM');
    expect(describeCheckIn(ci({ days: [1, 3, 5] }))).toBe('Mon, Wed & Fri at 8:00 AM');
    expect(describeCheckIn(ci({ days: [0], everyWeeks: 2 }))).toBe('Every 2 weeks · Sunday at 8:00 AM');
  });
});

describe('check-in messages', () => {
  const state = {
    ...defaultState(),
    events: [
      makeEvent({ id: 'a', calendarId: 'job-1', title: 'Tutoring', start: '2026-12-08T09:00', end: '2026-12-08T12:00' }),
      makeEvent({ id: 'b', calendarId: 'errands', title: 'Groceries', start: '2026-12-08T17:00', end: '2026-12-08T18:00' }),
    ],
  };

  it('summarizes today or tomorrow', () => {
    expect(checkInMessage(ci({ kind: 'today' }), state, d('2026-12-08T07:00'))).toEqual({ title: 'Today’s schedule', body: '3h of work · 9:00 AM Tutoring, 5:00 PM Groceries', date: '2026-12-08' });
    expect(checkInMessage(ci({ kind: 'tomorrow' }), state, d('2026-12-07T21:00'))!.date).toBe('2026-12-08');
    expect(agendaText(state, d('2026-12-09'))).toBe('Nothing on the calendar.');
  });

  it('says nothing for "plan my week" once that week is planned', () => {
    const plan = ci({ kind: 'plan', days: [0] });
    expect(checkInMessage(plan, state, d('2026-12-06T18:00'))!.body).toContain('Dec 7');
    const planned = { ...state, settings: { ...state.settings, lastPlannedWeek: '2026-12-07' } };
    expect(checkInMessage(plan, planned, d('2026-12-06T18:00'))).toBeNull();
  });
});

describe('check-in storage', () => {
  it('migrates the old Sunday prompt, keeping its time and on/off', () => {
    const s = normalizeState({ calendars: [{ id: 'a', name: 'A' }], settings: { sundayPrompt: { enabled: false, time: '19:30' } } });
    expect(s.settings.checkIns).toEqual([{ id: 'sunday-planning', kind: 'plan', days: [0], time: '19:30', everyWeeks: 1, startDate: '2026-01-04', enabled: false }]);
  });

  it('keeps an empty list (no check-ins) and repairs bad entries', () => {
    expect(normalizeState({ calendars: [{ id: 'a', name: 'A' }], settings: { checkIns: [] } }).settings.checkIns).toEqual([]);
    const s = normalizeState({ calendars: [{ id: 'a', name: 'A' }], settings: { checkIns: [{ id: 'z', kind: 'weird', days: [9, 1, 1], time: '06:15', everyWeeks: 12 }, { id: 'bad' }] } });
    expect(s.settings.checkIns).toEqual([{ id: 'z', kind: 'today', days: [1], time: '06:15', everyWeeks: 4, startDate: '2026-01-04', enabled: true }]);
  });

  it('new check-ins default to weekday mornings', () => {
    expect(newCheckIn({}, d('2026-12-08'))).toMatchObject({ kind: 'today', days: [1, 2, 3, 4, 5], time: '08:00', everyWeeks: 1, startDate: '2026-12-08' });
  });
});
