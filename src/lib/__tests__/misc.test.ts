import { describe, expect, it } from 'vitest';
import { pendingCheckIns } from '../../hooks/useReminders';
import { textColorFor } from '../colors';
import { sampleState } from '../sample';
import { defaultState, normalizeState } from '../storage';
import { expandAll } from '../recurrence';
import { findConflicts } from '../planning';
import { planningWeekStart, toDateKey } from '../dates';
import { d } from './helpers';

describe('pendingCheckIns (default Sunday planning check-in)', () => {
  const state = defaultState(); // plan check-in Sundays at 18:00, weeks start Monday
  const due = (s: typeof state, at: string, fired: Record<string, string> = {}) => pendingCheckIns(s, d(at), fired).filter((p) => p.message).length;

  it('fires on Sunday after the chosen time until the week is planned', () => {
    expect(due(state, '2026-12-06T17:59')).toBe(0);
    expect(due(state, '2026-12-06T18:00')).toBe(1);
    expect(due(state, '2026-12-07T18:00')).toBe(0); // Monday
    const planned = { ...state, settings: { ...state.settings, lastPlannedWeek: '2026-12-07' } };
    expect(due(planned, '2026-12-06T19:00')).toBe(0);
  });

  it('fires once per day and respects being off', () => {
    expect(due(state, '2026-12-06T19:00', { 'sunday-planning': '2026-12-06' })).toBe(0);
    expect(due(state, '2026-12-13T19:00', { 'sunday-planning': '2026-12-06' })).toBe(1);
    const off = { ...state, settings: { ...state.settings, checkIns: state.settings.checkIns.map((c) => ({ ...c, enabled: false })) } };
    expect(due(off, '2026-12-06T19:00')).toBe(0);
  });
});

describe('planningWeekStart', () => {
  it('targets the upcoming week on Sunday and the current week on its first day', () => {
    expect(toDateKey(planningWeekStart(d('2026-12-06T12:00'), 1))).toBe('2026-12-07'); // Sun → next Mon
    expect(toDateKey(planningWeekStart(d('2026-12-06T12:00'), 0))).toBe('2026-12-06'); // Sun-start week
    expect(toDateKey(planningWeekStart(d('2026-12-09T12:00'), 1))).toBe('2026-12-14'); // Wed → next week
  });
});

describe('textColorFor', () => {
  it('picks readable text by WCAG contrast', () => {
    expect(textColorFor('#000000')).toBe('#ffffff');
    expect(textColorFor('#ffffff')).toBe('#202124');
    expect(textColorFor('#f6bf26')).toBe('#202124'); // yellow → dark text
    expect(textColorFor('#3f51b5')).toBe('#ffffff'); // indigo → white text
    expect(textColorFor('not-a-color')).toBe('#ffffff');
  });
});

describe('sampleState', () => {
  it('is valid data with three jobs and a deliberate overlap', () => {
    const s = sampleState(d('2026-12-02T12:00'));
    expect(normalizeState(s)).toEqual(s);
    expect(s.calendars.filter((c) => c.kind === 'job')).toHaveLength(3);
    const week = expandAll(s.events, d('2026-11-30'), d('2026-12-07'));
    expect(findConflicts(week).length).toBeGreaterThanOrEqual(1);
  });
});
