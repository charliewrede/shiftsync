import { describe, expect, it } from 'vitest';
import { describeOffset, dueReminders } from '../notifications';
import { d, makeEvent } from './helpers';

describe('dueReminders', () => {
  const ev = makeEvent({ reminderMinutes: 30, recurrence: { freq: 'daily', interval: 1, end: { type: 'never' } } });

  it('fires once when the reminder time passes', () => {
    expect(dueReminders([ev], d('2026-12-07T08:29'), d('2026-12-07T08:30'))).toHaveLength(1);
    expect(dueReminders([ev], d('2026-12-07T08:30'), d('2026-12-07T08:31'))).toHaveLength(0);
  });

  it('finds the next occurrence of a recurring event', () => {
    const due = dueReminders([ev], d('2026-12-09T08:00'), d('2026-12-09T08:45'));
    expect(due.map((r) => r.occurrence.start)).toEqual(['2026-12-09T09:00']);
  });

  it('handles day-before reminders and skips events without reminders', () => {
    const dayBefore = makeEvent({ id: 'x', start: '2026-12-10T09:00', end: '2026-12-10T10:00', reminderMinutes: 1440 });
    const none = makeEvent({ id: 'y', reminderMinutes: null });
    expect(dueReminders([dayBefore, none], d('2026-12-09T08:59'), d('2026-12-09T09:00')).map((r) => r.occurrence.eventId)).toEqual(['x']);
  });

  it('respects skipped occurrences', () => {
    const skipped = { ...ev, exdates: ['2026-12-08T09:00'] };
    expect(dueReminders([skipped], d('2026-12-08T08:00'), d('2026-12-08T09:00'))).toHaveLength(0);
  });
});

describe('describeOffset', () => {
  it('formats offsets', () => {
    expect([0, 15, 60, 120, 1440, 10080].map(describeOffset)).toEqual(['at start time', '15 minutes', '1 hour', '2 hours', '1 day', '1 week']);
  });
});
