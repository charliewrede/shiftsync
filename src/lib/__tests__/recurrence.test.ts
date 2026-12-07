import { describe, expect, it } from 'vitest';
import { countBefore, describeRecurrence, expandEvent, remainingEnd, truncateBefore, withExdate } from '../recurrence';
import { d, makeEvent } from './helpers';

const starts = (ev: Parameters<typeof expandEvent>[0], from: string, to: string) => expandEvent(ev, d(from), d(to)).map((o) => o.start);

describe('expandEvent', () => {
  it('returns a one-off event only when it overlaps the range', () => {
    const ev = makeEvent();
    expect(starts(ev, '2026-12-07', '2026-12-08')).toEqual(['2026-12-07T09:00']);
    expect(starts(ev, '2026-12-08', '2026-12-09')).toEqual([]);
    expect(starts(ev, '2026-12-07T16:59', '2026-12-08')).toEqual(['2026-12-07T09:00']);
    expect(starts(ev, '2026-12-07T17:00', '2026-12-08')).toEqual([]); // end is exclusive
  });

  it('includes an overnight shift that started the previous day', () => {
    const ev = makeEvent({ start: '2026-12-07T22:00', end: '2026-12-08T06:00' });
    const occ = expandEvent(ev, d('2026-12-08'), d('2026-12-09'));
    expect(occ).toHaveLength(1);
    expect(occ[0]!.end).toBe('2026-12-08T06:00');
  });

  it('expands weekly rules on several weekdays', () => {
    // Mon Dec 7 2026; Mon/Wed/Fri
    const ev = makeEvent({ recurrence: { freq: 'weekly', interval: 1, byWeekday: [1, 3, 5], end: { type: 'never' } } });
    expect(starts(ev, '2026-12-06', '2026-12-20')).toEqual([
      '2026-12-07T09:00', '2026-12-09T09:00', '2026-12-11T09:00',
      '2026-12-14T09:00', '2026-12-16T09:00', '2026-12-18T09:00',
    ]);
  });

  it('skips weekdays before the first occurrence in the first week', () => {
    // Starts Wed Dec 9 with Mon/Wed rule: Mon Dec 7 must not appear.
    const ev = makeEvent({ start: '2026-12-09T09:00', end: '2026-12-09T12:00', recurrence: { freq: 'weekly', interval: 1, byWeekday: [1, 3], end: { type: 'never' } } });
    expect(starts(ev, '2026-12-01', '2026-12-15')).toEqual(['2026-12-09T09:00', '2026-12-14T09:00']);
  });

  it('supports every-other-week intervals', () => {
    const ev = makeEvent({ recurrence: { freq: 'weekly', interval: 2, byWeekday: [1], end: { type: 'never' } } });
    expect(starts(ev, '2026-12-01', '2027-01-15')).toEqual(['2026-12-07T09:00', '2026-12-21T09:00', '2027-01-04T09:00']);
  });

  it('counts COUNT before removing EXDATEs (RFC 5545)', () => {
    const ev = makeEvent({
      recurrence: { freq: 'daily', interval: 1, end: { type: 'count', count: 3 } },
      exdates: ['2026-12-08T09:00'],
    });
    expect(starts(ev, '2026-12-01', '2027-01-01')).toEqual(['2026-12-07T09:00', '2026-12-09T09:00']);
  });

  it('treats UNTIL as inclusive', () => {
    const ev = makeEvent({ recurrence: { freq: 'daily', interval: 1, end: { type: 'until', date: '2026-12-09' } } });
    expect(starts(ev, '2026-12-01', '2027-01-01')).toEqual(['2026-12-07T09:00', '2026-12-08T09:00', '2026-12-09T09:00']);
  });

  it('skips months without the 31st', () => {
    const ev = makeEvent({ start: '2027-01-31T10:00', end: '2027-01-31T11:00', recurrence: { freq: 'monthly', interval: 1, end: { type: 'never' } } });
    expect(starts(ev, '2027-01-01', '2027-06-01')).toEqual(['2027-01-31T10:00', '2027-03-31T10:00', '2027-05-31T10:00']);
  });

  it('places Feb 29 yearly events only in leap years', () => {
    const ev = makeEvent({ start: '2028-02-29T00:00', end: '2028-03-01T00:00', allDay: true, recurrence: { freq: 'yearly', interval: 1, end: { type: 'never' } } });
    expect(starts(ev, '2028-01-01', '2037-01-01')).toEqual(['2028-02-29T00:00', '2032-02-29T00:00', '2036-02-29T00:00']);
  });

  it('keeps wall-clock time across daylight-saving changes', () => {
    // US DST begins Sun Mar 14 2027 and ends Sun Nov 7 2027 (America/Denver in tests).
    const ev = makeEvent({ start: '2027-03-08T09:00', end: '2027-03-08T17:00', recurrence: { freq: 'weekly', interval: 1, byWeekday: [1], end: { type: 'never' } } });
    const occ = expandEvent(ev, d('2027-03-01'), d('2027-03-23'));
    expect(occ.map((o) => [o.start, o.end])).toEqual([
      ['2027-03-08T09:00', '2027-03-08T17:00'],
      ['2027-03-15T09:00', '2027-03-15T17:00'],
      ['2027-03-22T09:00', '2027-03-22T17:00'],
    ]);
  });

  it('keeps all-day events one calendar day long across DST', () => {
    const ev = makeEvent({ start: '2027-11-06T00:00', end: '2027-11-07T00:00', allDay: true, recurrence: { freq: 'daily', interval: 1, end: { type: 'count', count: 3 } } });
    const occ = expandEvent(ev, d('2027-11-01'), d('2027-11-30'));
    expect(occ.map((o) => o.end)).toEqual(['2027-11-07T00:00', '2027-11-08T00:00', '2027-11-09T00:00']);
  });

  it('expands far into the future without hanging', () => {
    const ev = makeEvent({ recurrence: { freq: 'daily', interval: 1, end: { type: 'never' } } });
    expect(starts(ev, '2036-12-07', '2036-12-09')).toEqual(['2036-12-07T09:00', '2036-12-08T09:00']);
  });
});

describe('series editing helpers', () => {
  const weekly = makeEvent({ recurrence: { freq: 'weekly', interval: 1, byWeekday: [1], end: { type: 'never' } } });

  it('withExdate removes one occurrence', () => {
    const ev = withExdate(weekly, '2026-12-14T09:00');
    expect(starts(ev, '2026-12-01', '2026-12-29')).toEqual(['2026-12-07T09:00', '2026-12-21T09:00', '2026-12-28T09:00']);
  });

  it('truncateBefore ends the series the day before', () => {
    const ev = truncateBefore(weekly, '2026-12-21T09:00')!;
    expect(ev.recurrence!.end).toEqual({ type: 'until', date: '2026-12-20' });
    expect(starts(ev, '2026-12-01', '2027-02-01')).toEqual(['2026-12-07T09:00', '2026-12-14T09:00']);
  });

  it('truncateBefore returns null at the first occurrence', () => {
    expect(truncateBefore(weekly, '2026-12-07T09:00')).toBeNull();
  });

  it('keeps total length for count-based series split in two', () => {
    const counted = makeEvent({ recurrence: { freq: 'weekly', interval: 1, byWeekday: [1], end: { type: 'count', count: 5 } } });
    expect(countBefore(counted, '2026-12-21T09:00')).toBe(2);
    expect(truncateBefore(counted, '2026-12-21T09:00')!.recurrence!.end).toEqual({ type: 'count', count: 2 });
    expect(remainingEnd(counted, '2026-12-21T09:00')).toEqual({ type: 'count', count: 3 });
  });
});

describe('describeRecurrence', () => {
  it('describes common rules', () => {
    expect(describeRecurrence(undefined, '2026-12-07T09:00')).toBe('Does not repeat');
    expect(describeRecurrence({ freq: 'daily', interval: 1, end: { type: 'never' } }, '2026-12-07T09:00')).toBe('Daily');
    expect(describeRecurrence({ freq: 'weekly', interval: 2, byWeekday: [3, 1], end: { type: 'count', count: 10 } }, '2026-12-07T09:00')).toBe('Every 2 weeks on Mon, Wed · 10 times');
    expect(describeRecurrence({ freq: 'monthly', interval: 1, end: { type: 'never' } }, '2026-12-07T09:00')).toBe('Monthly on day 7');
  });
});
