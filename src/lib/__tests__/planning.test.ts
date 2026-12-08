import { describe, expect, it } from 'vitest';
import { autoScheduleChores, commonTimes, conflictKeys, findConflicts, findFreeSlot, totalsByCalendar } from '../planning';
import type { Calendar, Occurrence } from '../types';
import { d } from './helpers';

const occ = (start: string, end: string, calendarId = 'job-1', title = 'Shift', allDay = false, payRateId?: string): Occurrence => ({
  key: `${title}::${start}`, eventId: title, calendarId, title, start, end, allDay, isRecurring: false, ...(payRateId ? { payRateId } : {}),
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

  it('ignores a remote job overlapping personal events, but not another job', () => {
    const cals: Calendar[] = [
      { id: 'job-1', name: 'Untapped (remote)', color: '#000', kind: 'job', visible: true, remote: true },
      { id: 'job-2', name: 'Cafe', color: '#000', kind: 'job', visible: true },
      { id: 'job-3', name: 'Tutoring (remote)', color: '#000', kind: 'job', visible: true, remote: true },
      { id: 'errands', name: 'Errands', color: '#000', kind: 'personal', visible: true },
    ];
    const remoteShift = occ('2026-12-07T09:00', '2026-12-07T13:00', 'job-1', 'Remote');
    const laundry = occ('2026-12-07T10:00', '2026-12-07T11:30', 'errands', 'Laundry');
    expect(findConflicts([remoteShift, laundry], cals)).toHaveLength(0);
    // Without calendars, every overlap counts (old behaviour).
    expect(findConflicts([remoteShift, laundry])).toHaveLength(1);

    const cafe = occ('2026-12-07T12:00', '2026-12-07T16:00', 'job-2', 'Cafe');
    const otherRemote = occ('2026-12-07T12:30', '2026-12-07T13:30', 'job-3', 'Other remote');
    const pairs = findConflicts([remoteShift, laundry, cafe, otherRemote], cals).map((c) => [c.a.title, c.b.title].sort().join(' + '));
    expect(pairs.sort()).toEqual(['Cafe + Other remote', 'Cafe + Remote', 'Other remote + Remote']);

    // An in-person job overlapping an errand is still a conflict.
    expect(findConflicts([cafe, occ('2026-12-07T15:00', '2026-12-07T15:30', 'errands', 'Groceries')], cals)).toHaveLength(1);
  });

  it('lets anything remote overlap personal events, but never two jobs', () => {
    const cals: Calendar[] = [
      { id: 'cafe', name: 'Cafe', color: '#000', kind: 'job', visible: true },
      { id: 'tutor', name: 'Tutoring', color: '#000', kind: 'job', visible: true, remote: true },
      { id: 'personal', name: 'Personal', color: '#000', kind: 'personal', visible: true },
      { id: 'online', name: 'Online classes', color: '#000', kind: 'personal', visible: true, remote: true },
    ];
    const at = (cal: string, title: string, attendance?: 'remote' | 'in-person') => ({ ...occ('2026-12-07T10:00', '2026-12-07T11:00', cal, title), ...(attendance ? { attendance } : {}) });
    const n = (...list: Occurrence[]) => findConflicts(list, cals).length;
    expect(n(at('cafe', 'Shift'), at('online', 'Lecture'))).toBe(0); // remote class during an in-person shift
    expect(n(at('cafe', 'Shift'), at('personal', 'Dentist'))).toBe(1); // both in person
    expect(n(at('personal', 'Dentist'), at('personal', 'Lunch'))).toBe(1);
    expect(n(at('personal', 'Dentist'), at('online', 'Lecture'))).toBe(0);
    expect(n(at('tutor', 'Remote shift'), at('cafe', 'Shift'))).toBe(1); // jobs always conflict
    // Per-event overrides beat the calendar default.
    expect(n(at('cafe', 'Shift'), at('personal', 'Zoom call', 'remote'))).toBe(0);
    expect(n(at('cafe', 'Shift'), at('online', 'In-person lab', 'in-person'))).toBe(1);
    expect(n(at('tutor', 'In-person session', 'in-person'), at('personal', 'Dentist'))).toBe(1);
  });

  it('detects an event fully inside another', () => {
    const list = [occ('2026-12-07T09:00', '2026-12-07T17:00', 'job-1', 'A'), occ('2026-12-07T10:00', '2026-12-07T11:00', 'job-2', 'B'), occ('2026-12-07T12:00', '2026-12-07T13:00', 'job-3', 'C')];
    expect(findConflicts(list)).toHaveLength(2);
  });
});

describe('totalsByCalendar', () => {
  it('sums hours and estimates earnings', () => {
    const cals: Calendar[] = [
      { id: 'job-1', name: 'Cafe', color: '#000', kind: 'job', visible: true, pay: { type: 'rates', rates: [{ id: 'r', name: 'Standard', amount: 15, per: 'hour' }] } },
      { id: 'job-2', name: 'Store', color: '#000', kind: 'job', visible: true },
    ];
    const totals = totalsByCalendar([occ('2026-12-07T09:00', '2026-12-07T13:30'), occ('2026-12-08T09:00', '2026-12-08T11:00'), occ('2026-12-08T12:00', '2026-12-08T14:00', 'job-2')], cals);
    expect(totals[0]).toMatchObject({ minutes: 390, count: 2, earnings: 97.5 });
    expect(totals[1]).toMatchObject({ minutes: 120, count: 1 });
    expect(totals[1]!.earnings).toBeUndefined();
  });

  it('pays each shift at its own rate (hourly and flat per-shift)', () => {
    const cals: Calendar[] = [{
      id: 'job-1', name: 'Untapped Learning', color: '#000', kind: 'job', visible: true,
      pay: { type: 'rates', rates: [
        { id: 'base', name: 'Tutoring', amount: 21, per: 'hour' },
        { id: 'lead', name: 'Lead', amount: 31, per: 'hour' },
        { id: 'event', name: 'Info night', amount: 50, per: 'shift' },
      ] },
    }];
    const totals = totalsByCalendar([
      occ('2026-12-07T09:00', '2026-12-07T11:00'), // no rate picked → default $21 × 2h
      occ('2026-12-08T09:00', '2026-12-08T12:00', 'job-1', 'L', false, 'lead'), // $31 × 3h
      occ('2026-12-09T18:00', '2026-12-09T19:30', 'job-1', 'E', false, 'event'), // flat $50
      occ('2026-12-10T09:00', '2026-12-10T10:00', 'job-1', 'X', false, 'deleted-rate'), // falls back to $21
    ], cals);
    expect(totals[0]!.earnings).toBe(42 + 93 + 50 + 21);
    expect(totals[0]!.byRate!.map((r) => [r.rate.name, r.minutes, r.count, r.earnings])).toEqual([
      ['Tutoring', 180, 2, 63],
      ['Lead', 180, 1, 93],
      ['Info night', 90, 1, 50],
    ]);
  });

  it('prorates a stipend regardless of hours worked', () => {
    const cals: Calendar[] = [
      { id: 'job-1', name: 'AmeriCorps', color: '#000', kind: 'job', visible: true, pay: { type: 'stipend', amount: 1300, period: 'month' } },
      { id: 'job-2', name: 'Weekly', color: '#000', kind: 'job', visible: true, pay: { type: 'stipend', amount: 200, period: 'week' } },
    ];
    const totals = totalsByCalendar([occ('2026-12-07T08:00', '2026-12-07T16:00')], cals);
    expect(totals[0]!.minutes).toBe(480);
    expect(totals[0]!.earnings).toBeCloseTo(300); // 1300 × 12 / 52
    expect(totals[0]!.stipend).toEqual({ perMonth: 1300, perWeek: 300 });
    expect(totals[0]!.byRate).toBeUndefined();
    expect(totals[1]!.earnings).toBe(200); // even with no shifts this week
    expect(totals[1]!.stipend!.perMonth).toBeCloseTo(866.67, 2);
    expect(totalsByCalendar([], cals, 14)[1]!.earnings).toBe(400);
  });

  it('ignores pay on personal calendars and empty plans', () => {
    const cals: Calendar[] = [
      { id: 'job-1', name: 'Gym', color: '#000', kind: 'personal', visible: true, pay: { type: 'rates', rates: [{ id: 'r', name: 'x', amount: 10, per: 'hour' }] } },
      { id: 'job-2', name: 'Empty', color: '#000', kind: 'job', visible: true, pay: { type: 'rates', rates: [] } },
    ];
    const totals = totalsByCalendar([occ('2026-12-07T08:00', '2026-12-07T09:00'), occ('2026-12-07T10:00', '2026-12-07T11:00', 'job-2')], cals);
    expect(totals.map((t) => t.earnings)).toEqual([undefined, undefined]);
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
