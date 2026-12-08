import { describe, expect, it } from 'vitest';
import { applyDelete, applyEdit, createEvent, draftForMove, draftFromEvent, shiftWallClock } from '../editing';
import { expandAll } from '../recurrence';
import type { CalEvent } from '../types';
import { d, makeEvent } from './helpers';

const NOW = '2026-12-06T12:00:00.000Z';
let n = 0;
const ids = () => `new-${++n}`;
const weekly = makeEvent({ id: 's', recurrence: { freq: 'weekly', interval: 1, byWeekday: [1], end: { type: 'never' } } });
const view = (events: CalEvent[]) => expandAll(events, d('2026-12-01'), d('2027-01-01')).map((o) => `${o.start}-${o.end.slice(11)} ${o.title}`);

describe('createEvent', () => {
  it('trims and fills defaults', () => {
    const ev = createEvent({ calendarId: 'job-1', title: '  ', start: '2026-12-07T09:00', end: '2026-12-07T08:00', allDay: false, reminderMinutes: 15, location: ' ' }, NOW, 'x');
    expect(ev).toMatchObject({ id: 'x', title: '(No title)', end: '2026-12-07T09:00', sequence: 0 });
    expect(ev.location).toBeUndefined();
  });
});

describe('attendance (remote / in person) per event', () => {
  it('is kept on create and copied into occurrences', () => {
    const e = createEvent({ ...draftFromEvent(makeEvent()), attendance: 'remote' }, '2026-12-01T00:00:00Z', 'x');
    expect(e.attendance).toBe('remote');
    expect(expandAll([e], d('2026-12-07'), d('2026-12-08'))[0]!.attendance).toBe('remote');
  });

  it('can be cleared back to the calendar default by editing', () => {
    const e = makeEvent({ attendance: 'remote' });
    const [edited] = applyEdit([e], e.id, e.start, { ...draftFromEvent(e), attendance: undefined }, 'all', '2026-12-02T00:00:00Z');
    expect(edited!.attendance).toBeUndefined();
  });
});

describe('applyEdit', () => {
  it('edits a one-off event and bumps its sequence', () => {
    const one = makeEvent({ id: 'o' });
    const [ev] = applyEdit([one], 'o', null, { ...draftFromEvent(one), title: 'Close', location: undefined }, 'all', NOW);
    expect(ev).toMatchObject({ title: 'Close', sequence: 1, updatedAt: NOW });
  });

  it('"this event" detaches one occurrence', () => {
    const draft = { ...draftFromEvent(weekly, { start: '2026-12-14T09:00', end: '2026-12-14T17:00' }), start: '2026-12-14T12:00', end: '2026-12-14T20:00' };
    const out = applyEdit([weekly], 's', '2026-12-14T09:00', draft, 'this', NOW, ids);
    expect(view(out)).toEqual([
      '2026-12-07T09:00-17:00 Shift',
      '2026-12-14T12:00-20:00 Shift',
      '2026-12-21T09:00-17:00 Shift',
      '2026-12-28T09:00-17:00 Shift',
    ]);
    expect(out.find((e) => e.id !== 's')!.recurrence).toBeUndefined();
  });

  it('"this and following" splits the series', () => {
    const draft = { ...draftFromEvent(weekly, { start: '2026-12-21T09:00', end: '2026-12-21T17:00' }), title: 'New hours', start: '2026-12-21T10:00', end: '2026-12-21T14:00' };
    const out = applyEdit([weekly], 's', '2026-12-21T09:00', draft, 'following', NOW, ids);
    expect(view(out)).toEqual([
      '2026-12-07T09:00-17:00 Shift',
      '2026-12-14T09:00-17:00 Shift',
      '2026-12-21T10:00-14:00 New hours',
      '2026-12-28T10:00-14:00 New hours',
    ]);
  });

  it('"all events" shifts the whole series by the same amount', () => {
    const draft = { ...draftFromEvent(weekly, { start: '2026-12-14T09:00', end: '2026-12-14T17:00' }), start: '2026-12-14T08:00', end: '2026-12-14T16:00' };
    const out = applyEdit([{ ...weekly, exdates: ['2026-12-21T09:00'] }], 's', '2026-12-14T09:00', draft, 'all', NOW);
    expect(out[0]!.start).toBe('2026-12-07T08:00');
    expect(out[0]!.exdates).toEqual(['2026-12-21T08:00']);
    expect(view(out)).toEqual(['2026-12-07T08:00-16:00 Shift', '2026-12-14T08:00-16:00 Shift', '2026-12-28T08:00-16:00 Shift']);
  });

  it('drag-moving a weekly occurrence to another day with "all" moves the weekday', () => {
    const draft = draftForMove(weekly, '2026-12-14T09:00', '2026-12-15T09:00', '2026-12-15T17:00', false);
    expect(draft.recurrence!.byWeekday).toEqual([2]);
    const out = applyEdit([weekly], 's', '2026-12-14T09:00', draft, 'all', NOW);
    expect(view(out).slice(0, 2)).toEqual(['2026-12-08T09:00-17:00 Shift', '2026-12-15T09:00-17:00 Shift']);
  });
});

describe('applyDelete', () => {
  it('deletes one, following, or all occurrences', () => {
    expect(view(applyDelete([weekly], 's', '2026-12-14T09:00', 'this', NOW))).toHaveLength(3);
    expect(view(applyDelete([weekly], 's', '2026-12-21T09:00', 'following', NOW))).toHaveLength(2);
    expect(applyDelete([weekly], 's', '2026-12-07T09:00', 'following', NOW)).toEqual([]);
    expect(applyDelete([weekly], 's', '2026-12-14T09:00', 'all', NOW)).toEqual([]);
  });
});

describe('shiftWallClock', () => {
  it('moves by days and time of day', () => {
    expect(shiftWallClock('2026-12-07T09:00', '2026-12-14T09:00', '2026-12-16T11:30')).toBe('2026-12-09T11:30');
  });
});

describe('pay rate on events', () => {
  it('keeps, changes and clears the pay rate through edits', () => {
    const shift = createEvent({ calendarId: 'job-1', title: 'Shift', start: '2026-12-07T09:00', end: '2026-12-07T12:00', allDay: false, reminderMinutes: null, payRateId: 'lead' }, NOW, 'p');
    expect(draftFromEvent(shift).payRateId).toBe('lead');
    const cleared = applyEdit([shift], 'p', null, { ...draftFromEvent(shift), payRateId: undefined }, 'this', NOW);
    expect(cleared[0]!.payRateId).toBeUndefined();
    const series = createEvent({ calendarId: 'job-1', title: 'S', start: '2026-12-07T09:00', end: '2026-12-07T12:00', allDay: false, reminderMinutes: null, recurrence: { freq: 'weekly', interval: 1, end: { type: 'never' } } }, NOW, 'sr');
    const one = applyEdit([series], 'sr', '2026-12-14T09:00', { ...draftFromEvent(series, { start: '2026-12-14T09:00', end: '2026-12-14T12:00' }), payRateId: 'lead' }, 'this', NOW, ids);
    const occs = expandAll(one, d('2026-12-07'), d('2026-12-22'));
    expect(occs.map((o) => o.payRateId)).toEqual([undefined, 'lead', undefined]);
    const all = applyEdit([series], 'sr', '2026-12-07T09:00', { ...draftFromEvent(series), payRateId: 'lead' }, 'all', NOW);
    expect(all[0]!.payRateId).toBe('lead');
  });
});
