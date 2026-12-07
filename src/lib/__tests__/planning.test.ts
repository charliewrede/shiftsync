import { describe, expect, it } from 'vitest';
import { autoScheduleChores, commonTimes, conflictKeys, findConflicts, findFreeSlot, totalsByCalendar } from '../planning';
import type { Calendar, Occurrence } from '../types';
import { d } from './helpers';

const occ = (start: string, end: string, calendarId = 'job-1', title = 'Shift', allDay = false): Occurrence => ({
  key: `${title}::${start}`, eventId: title, calendarId, title, start, end, allDay, isRecurring: false,
});

describe('test environment', () => {
  it('runs in a DST-observing time zone', () => {
    expect(new Date(2027, 0, 15).getTimezoneOffset()).not.toBe(new Date(2027, 6, 15).getTimezoneOffset());
  });
});

describe('findConflicts', () => {
  it('finds overlapping shifts across jobs and ignores touching ones', () => {
    const list = [
      occ('2026-12-07T09:00', '2026-12-07T13:00', 'job-1', 'A'),
      occ('2026-12-07T12:00', '2026-12-07T18:00', 'job-2', 'B'),
      occ('2026-12-07T18:00', '2026-12-07T22:00', 'job-3', 'C'), // touches B, no overlap
      occ('2026-12-07T00:00', '2026-12-08T00:00', 'personal', 'Holiday', true), // all-day ignored
    ];
    const conflicts = findConflicts(list);
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0]!.overlapMinutes).toBe(60);
    expect([...conflictKeys(conflicts)].sort()).toEqual(['A::2026-12-07T09:00', 'B::2026-12-07T12:00']);
  });

  it('detects an event fully inside another', () => {
    const list = [occ('2026-12-07T09:00', '2026-12-07T17:00', 'job-1', 'A'), occ('2026-12-07T10:00', '2026-12-07T11:00', 'job-2', 'B'), occ('2026-12-07T12:00', '2026-12-07T13:00', 'job-3', 'C')];
    expect(findConflicts(list)).toHaveLength(2);
  });
});

describe('totalsByCalendar', () => {
  it('sums hours and estimates earnings', () => {
    const cals: Calendar[] = [
      { id: 'job-1', name: 'Cafe', color: '#000', kind: 'job', visible: true, hourlyRate: 15 },
      { id: 'job-2', name: 'Store', color: '#000', kind: 'job', visible: true },
    ];
    const totals = totalsByCalendar([occ('2026-12-07T09:00', '2026-12-07T13:30'), occ('2026-12-08T09:00', '2026-12-08T11:00'), occ('2026-12-08T12:00', '2026-12-08T14:00', 'job-2')], cals);
    expect(totals[0]).toMatchObject({ minutes: 390, count: 2, earnings: 97.5 });
    expect(totals[1]).toMatchObject({ minutes: 120, count: 1 });
    expect(totals[1]!.earnings).toBeUndefined();
  });
});

describe('findFreeSlot', () => {
  const base = { fromDay: d('2026-12-07'), days: 7, windowStart: '08:00', windowEnd: '21:00', bufferMinutes: 30 };

  it('returns the window start on an empty day', () => {
    expect(findFreeSlot([], { ...base, durationMinutes: 60 })).toEqual({ start: '2026-12-07T08:00', end: '2026-12-07T09:00' });
  });

  it('keeps a buffer around shifts', () => {
    const busy = [occ('2026-12-07T08:00', '2026-12-07T12:00')];
    expect(findFreeSlot(busy, { ...base, durationMinutes: 60 })!.start).toBe('2026-12-07T12:30');
  });

  it('moves to the next day when the day is full', () => {
    const busy = [occ('2026-12-07T07:00', '2026-12-07T15:00'), occ('2026-12-07T15:30', '2026-12-07T22:00', 'job-2')];
    expect(findFreeSlot(busy, { ...base, durationMinutes: 90 })!.start).toBe('2026-12-08T08:00');
  });

  it('never proposes a time in the past and snaps to 15 minutes', () => {
    expect(findFreeSlot([], { ...base, durationMinutes: 30, notBefore: d('2026-12-07T10:07') })!.start).toBe('2026-12-07T10:15');
  });

  it('returns null when nothing fits', () => {
    expect(findFreeSlot([], { ...base, days: 1, durationMinutes: 14 * 60 })).toBeNull();
  });
});

describe('autoScheduleChores', () => {
  it('spreads chores over different days around existing shifts', () => {
    const busy = [occ('2026-12-07T08:00', '2026-12-07T16:00')];
    const proposals = autoScheduleChores(
      [{ id: 'l', title: 'Laundry', durationMinutes: 90 }, { id: 'g', title: 'Groceries', durationMinutes: 60 }],
      busy,
      d('2026-12-07'),
      { windowStart: '08:00', windowEnd: '21:00', bufferMinutes: 30 },
      d('2026-12-06T12:00'),
    );
    expect(proposals.map((p) => p.start)).toEqual(['2026-12-07T16:30', '2026-12-08T08:00']);
  });
});

describe('commonTimes', () => {
  it('ranks a calendar\'s shift times by frequency', () => {
    const e = (start: string, end: string, calendarId = 'job-1', updatedAt = '2026-01-01') => ({ calendarId, allDay: false, start: `2026-12-07T${start}`, end: `2026-12-07T${end}`, updatedAt });
    const presets = commonTimes([e('09:00', '17:00'), e('09:00', '17:00'), e('12:00', '20:00'), e('06:00', '10:00', 'job-2')], 'job-1');
    expect(presets).toEqual([{ start: '09:00', end: '17:00', count: 2 }, { start: '12:00', end: '20:00', count: 1 }]);
  });
});
