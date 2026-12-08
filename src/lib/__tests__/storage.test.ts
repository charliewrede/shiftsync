import { describe, expect, it } from 'vitest';
import { loadState, nextColor, normalizeState, PALETTE, parseBackup, saveState, serializeBackup, STORAGE_KEY } from '../storage';
import { makeEvent } from './helpers';

const memoryStorage = () => {
  const data = new Map<string, string>();
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), data };
};

describe('normalizeState', () => {
  it('returns defaults for garbage', () => {
    const s = normalizeState('nope');
    expect(s.calendars.map((c) => c.name)).toEqual(['Job 1', 'Job 2', 'Job 3', 'Personal', 'Errands & chores']);
    expect(s.events).toEqual([]);
  });

  it('drops invalid events and events on unknown calendars', () => {
    const s = normalizeState({
      calendars: [{ id: 'a', name: 'Cafe', kind: 'job' }],
      events: [
        makeEvent({ id: 'ok', calendarId: 'a' }),
        makeEvent({ id: 'orphan', calendarId: 'missing' }),
        { id: 'bad-date', calendarId: 'a', start: 'tomorrow', end: 'later' },
      ],
    });
    expect(s.events.map((e) => e.id)).toEqual(['ok']);
    expect(s.calendars[0]).toMatchObject({ name: 'Cafe', kind: 'job', visible: true });
  });

  it('sorts calendars by their saved order, keeping unordered ones at the end', () => {
    const s = normalizeState({ calendars: [{ id: 'a', name: 'A', order: 2 }, { id: 'b', name: 'B' }, { id: 'c', name: 'C', order: 0 }, { id: 'd', name: 'D', order: 1 }] });
    expect(s.calendars.map((c) => c.id)).toEqual(['c', 'd', 'a', 'b']);
  });

  it('picks the first unused palette color for a new calendar', () => {
    expect(nextColor([{ color: PALETTE[0]! }, { color: PALETTE[1]!.toUpperCase() }])).toBe(PALETTE[2]);
    expect(PALETTE).toContain(nextColor(PALETTE.map((color) => ({ color }))));
  });

  it('keeps a valid per-event attendance', () => {
    const s = normalizeState({ calendars: [{ id: 'a', name: 'A' }], events: [makeEvent({ id: '1', calendarId: 'a', attendance: 'remote' }), makeEvent({ id: '2', calendarId: 'a', attendance: 'online' as never })] });
    expect(s.events.map((e) => e.attendance)).toEqual(['remote', undefined]);
  });

  it('keeps the remote flag only when it is true', () => {
    const s = normalizeState({ calendars: [{ id: 'a', name: 'Remote', kind: 'job', remote: true }, { id: 'b', name: 'Cafe', kind: 'job', remote: 'yes' }, { id: 'c', name: 'Old', kind: 'job' }] });
    expect(s.calendars.map((c) => c.remote)).toEqual([true, undefined, undefined]);
  });

  it('repairs a recurrence with bad values', () => {
    const s = normalizeState({
      calendars: [{ id: 'a', name: 'Cafe' }],
      events: [makeEvent({ calendarId: 'a', recurrence: { freq: 'weekly', interval: 0, byWeekday: [1, 9], end: { type: 'count', count: -2 } } as never })],
    });
    expect(s.events[0]!.recurrence).toEqual({ freq: 'weekly', interval: 1, byWeekday: [1], end: { type: 'never' } });
  });
});

describe('persistence and backups', () => {
  it('round-trips through storage', () => {
    const store = memoryStorage();
    expect(loadState(store)).toBeNull();
    const state = normalizeState({ calendars: [{ id: 'a', name: 'Cafe', kind: 'job', hourlyRate: 16 }], events: [makeEvent({ calendarId: 'a' })] });
    saveState(state, store);
    expect(store.data.has(STORAGE_KEY)).toBe(true);
    expect(loadState(store)).toEqual(state);
  });

  it('migrates the old single hourlyRate to a pay plan and validates pay data', () => {
    const state = normalizeState({
      calendars: [
        { id: 'a', name: 'Cafe', kind: 'job', hourlyRate: 16 },
        { id: 'b', name: 'Tutor', kind: 'job', pay: { type: 'rates', rates: [{ id: 'x', name: 'Lead', amount: 31, per: 'shift' }, { id: 'x', name: 'dup' }, { id: 'y', amount: -5 }, 'junk'] } },
        { id: 'c', name: 'Corps', kind: 'job', pay: { type: 'stipend', amount: 1450, period: 'fortnight' } },
        { id: 'd', name: 'Bad', kind: 'job', pay: { type: 'bonus' } },
      ],
      events: [makeEvent({ calendarId: 'b', payRateId: 'x' }), { ...makeEvent({ id: 'e2', calendarId: 'b' }), payRateId: 42 }],
    });
    const [a, b, c, dd] = state.calendars;
    expect(a!.pay).toEqual({ type: 'rates', rates: [{ id: 'standard', name: 'Standard', amount: 16, per: 'hour' }] });
    expect(a).not.toHaveProperty('hourlyRate');
    expect(b!.pay).toEqual({ type: 'rates', rates: [{ id: 'x', name: 'Lead', amount: 31, per: 'shift' }, { id: 'y', name: 'Rate', amount: 0, per: 'hour' }] });
    expect(c!.pay).toEqual({ type: 'stipend', amount: 1450, period: 'month' });
    expect(dd!.pay).toBeUndefined();
    expect(state.events[0]!.payRateId).toBe('x');
    expect(state.events[1]).not.toHaveProperty('payRateId');
  });

  it('round-trips a backup file and rejects other JSON', () => {
    const state = normalizeState({ calendars: [{ id: 'a', name: 'Cafe' }], events: [makeEvent({ calendarId: 'a', notes: 'Bring apron' })] });
    expect(parseBackup(serializeBackup(state))).toEqual(state);
    expect(() => parseBackup('{"hello":1}')).toThrow(/not a ShiftSync backup/);
  });
});
