import { describe, expect, it } from 'vitest';
import { loadState, normalizeState, parseBackup, saveState, serializeBackup, STORAGE_KEY } from '../storage';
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

  it('round-trips a backup file and rejects other JSON', () => {
    const state = normalizeState({ calendars: [{ id: 'a', name: 'Cafe' }], events: [makeEvent({ calendarId: 'a', notes: 'Bring apron' })] });
    expect(parseBackup(serializeBackup(state))).toEqual(state);
    expect(() => parseBackup('{"hello":1}')).toThrow(/not a ShiftSync backup/);
  });
});
