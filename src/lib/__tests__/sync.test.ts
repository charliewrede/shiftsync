import { describe, expect, it } from 'vitest';
import { decryptDoc, deriveKeys, encryptDoc, generateSyncCode, mergeDocs, normalizeSyncCode, sameDoc, stampAll, TOMBSTONE_TTL_MS, trackChanges, withoutPristineDefaults, type SyncDoc } from '../sync';
import { defaultState } from '../storage';
import type { AppState } from '../types';
import { makeEvent } from './helpers';

const withEvents = (...events: ReturnType<typeof makeEvent>[]): AppState => ({ ...defaultState(), events });

/** A device's doc after it was created at t=100. */
function device(state: AppState): SyncDoc {
  return { state, stamps: stampAll(state, 100), tombstones: {} };
}

/** Apply a local change to a device's doc as the sync hook would. */
function change(doc: SyncDoc, next: AppState, now: number): SyncDoc {
  const { stamps, tombstones } = trackChanges(doc.state, next, doc, now);
  return { state: next, stamps, tombstones };
}

describe('sync codes', () => {
  it('generates 20-character grouped codes that normalize to themselves', () => {
    const code = generateSyncCode();
    expect(code).toMatch(/^[0-9A-HJKMNP-TV-Z]{4}(-[0-9A-HJKMNP-TV-Z]{4}){4}$/);
    expect(normalizeSyncCode(code)).toBe(code);
  });

  it('accepts sloppy input and rejects bad codes', () => {
    expect(normalizeSyncCode(' 7kqm 2xpa-9dfe ht4w r3nb ')).toBe('7KQM-2XPA-9DFE-HT4W-R3NB');
    expect(normalizeSyncCode('OOOO-IIII-LLLL-0000-1111')).toBe('0000-1111-1111-0000-1111');
    expect(normalizeSyncCode('7KQM-2XPA')).toBeNull();
    expect(normalizeSyncCode('UUUU-2XPA-9DFE-HT4W-R3NB')).toBeNull();
  });
});

describe('encryption', () => {
  it('round-trips a doc and derives a stable, code-specific space id', async () => {
    const code = '7KQM-2XPA-9DFE-HT4W-R3NB';
    const a = await deriveKeys(code);
    const b = await deriveKeys(code);
    const other = await deriveKeys('0000-2XPA-9DFE-HT4W-R3NB');
    expect(a.spaceId).toMatch(/^[a-f0-9]{64}$/);
    expect(a.spaceId).toBe(b.spaceId);
    expect(other.spaceId).not.toBe(a.spaceId);

    const doc = device(withEvents(makeEvent({ id: 'e1', title: 'Café shift' })));
    const blob = await encryptDoc(doc, a.key);
    expect(blob).not.toContain('Caf');
    const back = await decryptDoc(blob, b.key);
    expect(sameDoc(back, doc)).toBe(true);
    await expect(decryptDoc(blob, other.key)).rejects.toThrow();
  });
});

describe('trackChanges', () => {
  it('stamps added and edited items and tombstones removed ones', () => {
    const before = device(withEvents(makeEvent({ id: 'a' }), makeEvent({ id: 'b' })));
    const next = withEvents(makeEvent({ id: 'a', title: 'Edited' }), makeEvent({ id: 'c' }));
    const r = trackChanges(before.state, next, before, 200);
    expect(r.changed).toBe(true);
    expect(r.stamps['ev:a']).toBe(200);
    expect(r.stamps['ev:c']).toBe(200);
    expect(r.stamps['ev:b']).toBeUndefined();
    expect(r.tombstones['ev:b']).toBe(200);
    expect(r.stamps['cal:job-1']).toBe(100);
  });

  it('ignores per-device settings', () => {
    const before = device(defaultState());
    const next = { ...before.state, settings: { ...before.state.settings, notificationsEnabled: true, lastExportAt: '2026-12-07T00:00:00Z' } };
    expect(trackChanges(before.state, next, before, 200).changed).toBe(false);
  });
});

describe('mergeDocs', () => {
  const base = device(withEvents(makeEvent({ id: 'a' }), makeEvent({ id: 'b' })));

  it('keeps edits made to different events on two devices', () => {
    const phone = change(base, withEvents(makeEvent({ id: 'a', title: 'Phone edit' }), makeEvent({ id: 'b' })), 200);
    const mac = change(base, withEvents(makeEvent({ id: 'a' }), makeEvent({ id: 'b', title: 'Mac edit' }), makeEvent({ id: 'n', title: 'New on Mac' })), 210);
    const merged = mergeDocs(phone, mac);
    expect(merged.state.events.map((e) => [e.id, e.title])).toEqual([
      ['a', 'Phone edit'],
      ['b', 'Mac edit'],
      ['n', 'New on Mac'],
    ]);
    // Merging is symmetric in content.
    expect(mergeDocs(mac, phone).state.events.map((e) => e.title).sort()).toEqual(merged.state.events.map((e) => e.title).sort());
  });

  it('lets the later edit win when both devices edit the same event', () => {
    const phone = change(base, withEvents(makeEvent({ id: 'a', title: 'Earlier' }), makeEvent({ id: 'b' })), 200);
    const mac = change(base, withEvents(makeEvent({ id: 'a', title: 'Later' }), makeEvent({ id: 'b' })), 300);
    expect(mergeDocs(phone, mac).state.events[0]!.title).toBe('Later');
    expect(mergeDocs(mac, phone).state.events[0]!.title).toBe('Later');
  });

  it('applies deletions, unless the item was edited afterwards', () => {
    const phone = change(base, withEvents(makeEvent({ id: 'b' })), 200); // deleted "a"
    const merged = mergeDocs(base, phone, 1000);
    expect(merged.state.events.map((e) => e.id)).toEqual(['b']);
    expect(merged.tombstones['ev:a']).toBe(200);

    const mac = change(base, withEvents(makeEvent({ id: 'a', title: 'Edited after' }), makeEvent({ id: 'b' })), 300);
    expect(mergeDocs(phone, mac).state.events.map((e) => e.id).sort()).toEqual(['a', 'b']);
  });

  it('forgets very old tombstones', () => {
    const phone = change(base, withEvents(makeEvent({ id: 'b' })), 200);
    expect(mergeDocs(base, phone, 200 + TOMBSTONE_TTL_MS + 1).tombstones).toEqual({});
  });

  it('drops events of a calendar deleted on the other device', () => {
    const state = withEvents(makeEvent({ id: 'a', calendarId: 'job-2' }));
    const mac = device(state);
    const phone = change(mac, { ...state, calendars: state.calendars.filter((c) => c.id !== 'job-2'), events: [] }, 200);
    const macAddsShift = change(mac, withEvents(makeEvent({ id: 'a', calendarId: 'job-2' }), makeEvent({ id: 'x', calendarId: 'job-2' })), 150);
    const merged = mergeDocs(macAddsShift, phone);
    expect(merged.state.calendars.some((c) => c.id === 'job-2')).toBe(false);
    expect(merged.state.events).toEqual([]);
    expect(merged.stamps['ev:x']).toBeUndefined();
  });

  it('keeps this device’s notification setting', () => {
    const phone = { ...base, state: { ...base.state, settings: { ...base.state.settings, notificationsEnabled: true } } };
    const mac = change(base, { ...base.state, settings: { ...base.state.settings, weekStartsOn: 0 as const } }, 200);
    const merged = mergeDocs(phone, mac);
    expect(merged.state.settings.weekStartsOn).toBe(0);
    expect(merged.state.settings.notificationsEnabled).toBe(true);
  });

  it('is stable: merging a merged doc with itself changes nothing', () => {
    const phone = change(base, withEvents(makeEvent({ id: 'a', title: 'X' })), 200);
    const merged = mergeDocs(phone, base);
    expect(sameDoc(mergeDocs(merged, merged), merged)).toBe(true);
  });
});

describe('calendar changes across devices', () => {
  it('syncs a reordered list and a calendar added on the other device', () => {
    const start = device({ ...defaultState(), calendars: defaultState().calendars.map((c, i) => ({ ...c, order: i })) });
    // Mac moves "Personal" to the top.
    const macCals = [...start.state.calendars];
    const personal = macCals.splice(3, 1)[0]!;
    const mac = change(start, { ...start.state, calendars: [personal, ...macCals].map((c, i) => ({ ...c, order: i })) }, 200);
    // Phone adds a new job at the end.
    const phone = change(start, { ...start.state, calendars: [...start.state.calendars, { id: 'gym', name: 'Gym', color: '#000000', kind: 'personal' as const, visible: true, order: 5 }] }, 210);
    const merged = mergeDocs(phone, mac);
    expect(merged.state.calendars.map((c) => c.id)).toEqual(['personal', 'job-1', 'job-2', 'job-3', 'errands', 'gym']);
  });
});

describe('joining', () => {
  it('drops untouched starter calendars but keeps used or renamed ones', () => {
    const s = defaultState();
    s.calendars = s.calendars.map((c) => (c.id === 'job-2' ? { ...c, name: 'Café' } : c));
    s.events = [makeEvent({ calendarId: 'personal' })];
    expect(withoutPristineDefaults(s).calendars.map((c) => c.id)).toEqual(['job-2', 'personal']);
  });

  it('adds a second device’s own events without overriding the first device', () => {
    const mac = device({ ...withEvents(makeEvent({ id: 'm' })), calendars: defaultState().calendars.map((c) => (c.id === 'job-1' ? { ...c, name: 'Untapped' } : c)) });
    const phoneLocal = withEvents(makeEvent({ id: 'p', title: 'Phone only' }));
    const merged = mergeDocs({ state: withoutPristineDefaults(phoneLocal), stamps: {}, tombstones: {} }, mac);
    expect(merged.state.calendars.find((c) => c.id === 'job-1')!.name).toBe('Untapped');
    expect(merged.state.events.map((e) => e.id).sort()).toEqual(['m', 'p']);
  });
});
