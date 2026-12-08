/**
 * Device sync: pure logic (no network, no React).
 *
 * Model
 * -----
 * Each device keeps its normal `AppState` plus sync metadata: a timestamp for
 * every item it knows about (`stamps`) and a timestamp for every item it has
 * deleted (`tombstones`). Items are calendars (`cal:<id>`), events
 * (`ev:<id>`) and the shared settings (`settings`). Stamps are derived by
 * diffing the state before and after each change, so the store and the data
 * model don't need to know sync exists.
 *
 * Merging two copies picks, per item, whichever side touched it last. Edits
 * to different shifts on two devices therefore both survive, even if both
 * devices were offline.
 *
 * Privacy
 * -------
 * The sync code never leaves the device. Two keys are derived from it: one
 * names the storage slot on the server, the other encrypts the data with
 * AES-GCM before upload. The server only ever sees an opaque blob.
 */
import type { AppState, CalEvent, Calendar, Settings } from './types';
import { defaultCalendars, normalizeState } from './storage';

export interface SyncDoc {
  state: AppState;
  stamps: Record<string, number>;
  tombstones: Record<string, number>;
}

/** Tombstones older than this are forgotten (a device offline longer could resurrect a deleted item). */
export const TOMBSTONE_TTL_MS = 180 * 24 * 60 * 60 * 1000;

/** Settings that belong to one device and are never synced. */
const DEVICE_SETTINGS = ['notificationsEnabled', 'lastExportAt'] as const satisfies readonly (keyof Settings)[];

// ---------------------------------------------------------------------------
// Sync codes
// ---------------------------------------------------------------------------

/** Crockford base32: no I, L, O or U, so codes are easy to read aloud and type. */
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const CODE_LENGTH = 20; // 100 bits

/** A new random sync code, e.g. `7KQM-2XPA-9DFE-HT4W-R3NB`. */
export function generateSyncCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(CODE_LENGTH));
  let raw = '';
  for (const b of bytes) raw += ALPHABET[b & 31];
  return formatSyncCode(raw);
}

export const formatSyncCode = (raw: string) => raw.match(/.{1,4}/g)!.join('-');

/** Clean up a typed or pasted code; returns `null` if it isn't a valid code. */
export function normalizeSyncCode(input: string): string | null {
  const raw = input
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, '')
    .replace(/O/g, '0')
    .replace(/[IL]/g, '1');
  if (raw.length !== CODE_LENGTH || [...raw].some((c) => !ALPHABET.includes(c))) return null;
  return formatSyncCode(raw);
}

// ---------------------------------------------------------------------------
// Keys and encryption
// ---------------------------------------------------------------------------

export interface SyncKeys {
  /** Hex id of this code's storage slot on the server. */
  spaceId: string;
  key: CryptoKey;
}

const enc = new TextEncoder();
const dec = new TextDecoder();

export async function deriveKeys(code: string): Promise<SyncKeys> {
  const base = await crypto.subtle.importKey('raw', enc.encode(code.replace(/-/g, '')), 'HKDF', false, ['deriveBits', 'deriveKey']);
  const hkdf = (info: string) => ({ name: 'HKDF', hash: 'SHA-256', salt: enc.encode('shiftsync-sync-v1'), info: enc.encode(info) });
  const idBits = await crypto.subtle.deriveBits(hkdf('space-id'), base, 256);
  const key = await crypto.subtle.deriveKey(hkdf('data-key'), base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  return { spaceId: [...new Uint8Array(idBits)].map((b) => b.toString(16).padStart(2, '0')).join(''), key };
}

const toBase64 = (bytes: Uint8Array) => {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};
const fromBase64 = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

export async function encryptDoc(doc: SyncDoc, key: CryptoKey): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify({ v: 1, ...doc }))));
  const out = new Uint8Array(iv.length + cipher.length);
  out.set(iv);
  out.set(cipher, iv.length);
  return toBase64(out);
}

/** Decrypts and validates a blob from the server. Throws if it can't be read. */
export async function decryptDoc(blob: string, key: CryptoKey): Promise<SyncDoc> {
  const bytes = fromBase64(blob);
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.subarray(0, 12) }, key, bytes.subarray(12));
  const raw = JSON.parse(dec.decode(plain)) as Partial<SyncDoc>;
  return { state: normalizeState(raw.state), stamps: numberMap(raw.stamps), tombstones: numberMap(raw.tombstones) };
}

function numberMap(v: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (typeof v === 'object' && v !== null) for (const [k, n] of Object.entries(v)) if (typeof n === 'number' && Number.isFinite(n)) out[k] = n;
  return out;
}

// ---------------------------------------------------------------------------
// Change tracking
// ---------------------------------------------------------------------------

/** Settings minus the per-device fields, as compared and synced. */
function sharedSettings(s: Settings): Omit<Settings, (typeof DEVICE_SETTINGS)[number]> {
  const copy: Partial<Settings> = { ...s };
  for (const k of DEVICE_SETTINGS) delete copy[k];
  return copy as Omit<Settings, (typeof DEVICE_SETTINGS)[number]>;
}

/** Every syncable item in a state, keyed `cal:<id>`, `ev:<id>` or `settings`, as comparable JSON. */
function items(state: AppState): Map<string, string> {
  const m = new Map<string, string>();
  for (const c of state.calendars) m.set(`cal:${c.id}`, JSON.stringify(c));
  for (const e of state.events) m.set(`ev:${e.id}`, JSON.stringify(e));
  m.set('settings', JSON.stringify(sharedSettings(state.settings)));
  return m;
}

/**
 * Record what changed between two states: new or edited items get stamped
 * `now`, removed items get a tombstone. Returns new maps (inputs untouched).
 */
export function trackChanges(prev: AppState, next: AppState, meta: Pick<SyncDoc, 'stamps' | 'tombstones'>, now: number) {
  const stamps = { ...meta.stamps };
  const tombstones = { ...meta.tombstones };
  const before = items(prev);
  const after = items(next);
  let changed = false;
  for (const [k, json] of after) {
    if (before.get(k) !== json) {
      stamps[k] = now;
      delete tombstones[k];
      changed = true;
    }
  }
  for (const k of before.keys()) {
    if (!after.has(k)) {
      tombstones[k] = now;
      delete stamps[k];
      changed = true;
    }
  }
  return { stamps, tombstones, changed };
}

/** Stamp every item in a state (used when this device starts a new sync space). */
export function stampAll(state: AppState, now: number): Record<string, number> {
  return Object.fromEntries([...items(state).keys()].map((k) => [k, now]));
}

/**
 * Before joining a sync space, drop the starter calendars ("Job 1", "Personal"…)
 * that this device never touched and that have no events, so joining doesn't
 * bring back calendars the other device already deleted or renamed away.
 */
export function withoutPristineDefaults(state: AppState): AppState {
  const defaults = new Map(defaultCalendars().map((c) => [c.id, JSON.stringify(c)]));
  const used = new Set(state.events.map((e) => e.calendarId));
  return { ...state, calendars: state.calendars.filter((c) => used.has(c.id) || defaults.get(c.id) !== JSON.stringify(c)) };
}

// ---------------------------------------------------------------------------
// Merging
// ---------------------------------------------------------------------------

/**
 * Merge this device's copy with the server's. For each item the most recent
 * change wins (an edit, or a deletion); on an exact tie the server's copy
 * wins so every device converges on the same result. Settings that belong to
 * this device are kept from `local`.
 */
export function mergeDocs(local: SyncDoc, remote: SyncDoc, now: number = Date.now()): SyncDoc {
  const stamps: Record<string, number> = {};
  const tombstones: Record<string, number> = {};
  const cutoff = now - TOMBSTONE_TTL_MS;

  function pick<T extends { id: string }>(prefix: string, mine: T[], theirs: T[]): T[] {
    const localById = new Map(mine.map((x) => [x.id, x]));
    const remoteById = new Map(theirs.map((x) => [x.id, x]));
    // Keep the server's order, then append anything only this device has.
    const ids = [...new Set([...theirs.map((x) => x.id), ...mine.map((x) => x.id), ...idsOf(prefix, local.tombstones), ...idsOf(prefix, remote.tombstones)])];
    const out: T[] = [];
    for (const id of ids) {
      const k = prefix + id;
      const l = localById.get(id);
      const r = remoteById.get(id);
      const lt = l ? (local.stamps[k] ?? 0) : -Infinity;
      const rt = r ? (remote.stamps[k] ?? 0) : -Infinity;
      const dead = Math.max(local.tombstones[k] ?? -Infinity, remote.tombstones[k] ?? -Infinity);
      const best = Math.max(lt, rt);
      if (dead >= best) {
        if (dead >= cutoff) tombstones[k] = dead;
        continue;
      }
      out.push(rt >= lt ? r! : l!);
      stamps[k] = best;
    }
    return out;
  }

  const calendars = pick<Calendar>('cal:', local.state.calendars, remote.state.calendars);
  const events = pick<CalEvent>('ev:', local.state.events, remote.state.events);

  const lst = local.stamps.settings ?? 0;
  const rst = remote.stamps.settings ?? 0;
  const winner = rst >= lst ? remote.state.settings : local.state.settings;
  stamps.settings = Math.max(lst, rst);
  const settings: Settings = { ...winner };
  for (const k of DEVICE_SETTINGS) {
    if (local.state.settings[k] === undefined) delete settings[k];
    else (settings as unknown as Record<string, unknown>)[k] = local.state.settings[k];
  }

  // Validate the result (drops events whose calendar was deleted elsewhere).
  const state = normalizeState({ version: 1, calendars, events, settings });
  const kept = new Set(state.events.map((e) => `ev:${e.id}`));
  for (const k of Object.keys(stamps)) {
    if (k.startsWith('ev:') && !kept.has(k)) {
      delete stamps[k];
      tombstones[k] = now;
    }
  }
  return { state, stamps, tombstones };
}

function idsOf(prefix: string, map: Record<string, number>): string[] {
  return Object.keys(map)
    .filter((k) => k.startsWith(prefix))
    .map((k) => k.slice(prefix.length));
}

/** True if two docs hold the same data (ignores order of keys in the maps). */
export function sameDoc(a: SyncDoc, b: SyncDoc): boolean {
  return JSON.stringify(a.state) === JSON.stringify(b.state) && sameMap(a.stamps, b.stamps) && sameMap(a.tombstones, b.tombstones);
}

const sameMap = (a: Record<string, number>, b: Record<string, number>) => {
  const ka = Object.keys(a);
  return ka.length === Object.keys(b).length && ka.every((k) => a[k] === b[k]);
};
