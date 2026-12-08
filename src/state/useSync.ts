/**
 * Keeps this device in sync with the user's other devices through the sync
 * server. Local changes are pushed about a second after they happen; other
 * devices' changes are pulled every few seconds while the app is visible,
 * and immediately when it comes back to the foreground or back online.
 * Everything keeps working offline and catches up later.
 *
 * See `lib/sync.ts` for the data model and merge rules.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AppState } from '../lib/types';
import type { Store } from './useStore';
import { decryptDoc, deriveKeys, encryptDoc, generateSyncCode, mergeDocs, normalizeSyncCode, sameDoc, stampAll, trackChanges, withoutPristineDefaults, type SyncDoc, type SyncKeys } from '../lib/sync';
import { deleteSpace, getSpace, OfflineError, putSpace, syncAvailable } from '../lib/syncApi';

export const SYNC_META_KEY = 'shiftsync:sync';
const POLL_MS = 5_000;
const PUSH_DELAY_MS = 800;

interface SyncMeta {
  code: string;
  /** Server revision this device last saw. */
  rev: number;
  stamps: Record<string, number>;
  tombstones: Record<string, number>;
  /** Local changes not yet on the server. */
  dirty: boolean;
  lastSyncedAt?: string;
}

export type SyncStatus = 'off' | 'syncing' | 'synced' | 'offline' | 'error';

export interface Sync {
  /** False when this build has no sync server configured. */
  available: boolean;
  code: string | null;
  status: SyncStatus;
  lastSyncedAt: string | null;
  error: string | null;
  /** Start a new sync space with this device's data. Returns the code. */
  start: () => Promise<string>;
  /** Link to an existing space. `replaceLocal` discards this device's data instead of merging it. */
  join: (code: string, opts?: { replaceLocal?: boolean }) => Promise<void>;
  /** Stop syncing on this device; with `everywhere`, also delete the server copy (unlinks all devices). */
  stop: (opts?: { everywhere?: boolean }) => Promise<void>;
  syncNow: () => void;
}

function loadMeta(): SyncMeta | null {
  try {
    const raw = JSON.parse(localStorage.getItem(SYNC_META_KEY) ?? 'null') as SyncMeta | null;
    return raw && typeof raw.code === 'string' && typeof raw.rev === 'number' ? raw : null;
  } catch {
    return null;
  }
}
const saveMeta = (m: SyncMeta) => localStorage.setItem(SYNC_META_KEY, JSON.stringify(m));
const clearMeta = () => localStorage.removeItem(SYNC_META_KEY);

/** Thrown to the UI with a message meant for people. */
export class SyncError extends Error {}

export function useSync(store: Store, onUnlinked?: (reason: string) => void): Sync {
  const [code, setCode] = useState<string | null>(() => loadMeta()?.code ?? null);
  const [status, setStatus] = useState<SyncStatus>(() => (loadMeta() ? 'syncing' : 'off'));
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(() => loadMeta()?.lastSyncedAt ?? null);
  const [error, setError] = useState<string | null>(null);

  // The state this device's stamps account for; anything newer is a local change.
  const knownRef = useRef<AppState>(store.state);
  const stateRef = useRef<AppState>(store.state);
  stateRef.current = store.state;
  const storeRef = useRef(store);
  storeRef.current = store;
  const unlinkedRef = useRef(onUnlinked);
  unlinkedRef.current = onUnlinked;

  const keysRef = useRef<{ code: string; keys: SyncKeys } | null>(null);
  const keysFor = async (c: string) => {
    if (keysRef.current?.code !== c) keysRef.current = { code: c, keys: await deriveKeys(c) };
    return keysRef.current.keys;
  };

  /** Bumped on every tracked local change, so a sync can tell if more changes arrived meanwhile. */
  const generation = useRef(0);
  const running = useRef(false);
  const again = useRef(false);
  const timer = useRef<number | undefined>(undefined);

  /** Record local changes since the last known state into the sync metadata. */
  const track = useCallback((state: AppState) => {
    const prev = knownRef.current;
    if (prev === state) return false;
    knownRef.current = state;
    const meta = loadMeta();
    if (!meta) return false;
    const r = trackChanges(prev, state, meta, Date.now());
    if (!r.changed) return false;
    saveMeta({ ...meta, stamps: r.stamps, tombstones: r.tombstones, dirty: true });
    generation.current++;
    return true;
  }, []);

  /** Replace local state with a merged copy without it counting as a local change. */
  const applyMerged = (merged: SyncDoc) => {
    if (JSON.stringify(merged.state) === JSON.stringify(knownRef.current)) return;
    knownRef.current = merged.state;
    storeRef.current.applyRemote(merged.state);
  };

  const unlink = (reason: string) => {
    clearMeta();
    setCode(null);
    setStatus('off');
    setLastSyncedAt(null);
    unlinkedRef.current?.(reason);
  };

  const runSync = useCallback(async () => {
    if (running.current) {
      again.current = true;
      return;
    }
    let meta = loadMeta();
    if (!meta) return;
    running.current = true;
    setStatus('syncing');
    try {
      const { spaceId, key } = await keysFor(meta.code);
      for (let attempt = 0; attempt < 5; attempt++) {
        meta = loadMeta();
        if (!meta) return;
        const remote = await getSpace(spaceId, meta.rev);

        let toPush: SyncDoc | null;
        let baseRev = meta.rev;
        if (remote.unchanged) {
          if (!meta.dirty) {
            saveMeta({ ...meta, lastSyncedAt: new Date().toISOString() });
            break;
          }
          track(stateRef.current);
          meta = loadMeta()!;
          toPush = { state: knownRef.current, stamps: meta.stamps, tombstones: meta.tombstones };
        } else if (remote.data === null) {
          // The space was deleted from another device.
          if (meta.rev > 0) return unlink('Sync was turned off on another device. Your schedule is still saved on this device.');
          toPush = { state: knownRef.current, stamps: meta.stamps, tombstones: meta.tombstones };
        } else {
          const remoteDoc = await decryptDoc(remote.data, key);
          // Merge synchronously against the very latest local state.
          track(stateRef.current);
          meta = loadMeta();
          if (!meta) return;
          const merged = mergeDocs({ state: knownRef.current, stamps: meta.stamps, tombstones: meta.tombstones }, remoteDoc);
          applyMerged(merged);
          baseRev = remote.rev;
          const needsPush = !sameDoc(merged, remoteDoc);
          meta = { ...meta, rev: remote.rev, stamps: merged.stamps, tombstones: merged.tombstones, dirty: needsPush };
          if (!needsPush) meta.lastSyncedAt = new Date().toISOString();
          saveMeta(meta);
          toPush = needsPush ? merged : null;
        }
        if (!toPush) break;

        const gen = generation.current;
        const res = await putSpace(spaceId, baseRev, await encryptDoc(toPush, key));
        if (!res.ok) {
          // Someone else wrote first: loop to fetch, merge and retry.
          const m = loadMeta();
          if (m) saveMeta({ ...m, rev: -1, dirty: true });
          continue;
        }
        const m = loadMeta();
        if (!m) return;
        const changedMeanwhile = generation.current !== gen;
        saveMeta({ ...m, rev: res.rev, dirty: changedMeanwhile, lastSyncedAt: new Date().toISOString() });
        if (!changedMeanwhile) break;
      }
      const m = loadMeta();
      if (m) {
        setLastSyncedAt(m.lastSyncedAt ?? null);
        setStatus(m.dirty ? 'syncing' : 'synced');
        if (m.dirty) again.current = true;
      }
      setError(null);
    } catch (err) {
      if (err instanceof OfflineError || !navigator.onLine) {
        setStatus('offline');
      } else {
        setStatus('error');
        setError(err instanceof DOMException || err instanceof SyntaxError ? "Couldn't read the synced data. Is the sync code right?" : err instanceof Error ? err.message : String(err));
      }
    } finally {
      running.current = false;
      if (again.current) {
        again.current = false;
        schedule(PUSH_DELAY_MS);
      }
    }
  }, [track]);

  const schedule = useCallback(
    (delay: number) => {
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => void runSync(), delay);
    },
    [runSync],
  );

  // Track local edits and push them shortly after.
  useEffect(() => {
    if (track(store.state)) schedule(PUSH_DELAY_MS);
  }, [store.state, track, schedule]);

  // Poll while visible; sync right away when coming back to the app or online.
  useEffect(() => {
    if (!code) return;
    schedule(0);
    const poll = window.setInterval(() => {
      if (document.visibilityState === 'visible') void runSync();
    }, POLL_MS);
    const wake = () => {
      if (document.visibilityState === 'visible') schedule(0);
    };
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('focus', wake);
    window.addEventListener('online', wake);
    return () => {
      window.clearInterval(poll);
      window.clearTimeout(timer.current);
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('focus', wake);
      window.removeEventListener('online', wake);
    };
  }, [code, runSync, schedule]);

  const start = useCallback(async () => {
    const newCode = generateSyncCode();
    const { spaceId, key } = await keysFor(newCode);
    const state = stateRef.current;
    knownRef.current = state;
    const doc: SyncDoc = { state, stamps: stampAll(state, Date.now()), tombstones: {} };
    try {
      const res = await putSpace(spaceId, 0, await encryptDoc(doc, key));
      if (!res.ok) throw new SyncError('Please try again.');
      const now = new Date().toISOString();
      saveMeta({ code: newCode, rev: res.rev, stamps: doc.stamps, tombstones: {}, dirty: false, lastSyncedAt: now });
      setLastSyncedAt(now);
    } catch (err) {
      throw err instanceof OfflineError ? new SyncError("Couldn't reach the sync server. Check your internet connection.") : err;
    }
    setError(null);
    setStatus('synced');
    setCode(newCode);
    return newCode;
  }, []);

  const join = useCallback(async (input: string, opts: { replaceLocal?: boolean } = {}) => {
    const c = normalizeSyncCode(input);
    if (!c) throw new SyncError('That doesn’t look like a sync code. It has 20 letters and numbers, like 7KQM-2XPA-9DFE-HT4W-R3NB.');
    const { key, spaceId } = await keysFor(c);
    let remote;
    try {
      remote = await getSpace(spaceId);
    } catch (err) {
      throw err instanceof OfflineError ? new SyncError("Couldn't reach the sync server. Check your internet connection.") : err;
    }
    if (remote.unchanged || remote.data === null) throw new SyncError('No synced schedule uses that code. Check it and try again.');
    let remoteDoc: SyncDoc;
    try {
      remoteDoc = await decryptDoc(remote.data, key);
    } catch {
      throw new SyncError("Couldn't read the synced data with that code.");
    }
    const current = stateRef.current;
    const localState = opts.replaceLocal ? { ...current, calendars: [], events: [] } : withoutPristineDefaults(current);
    const merged = mergeDocs({ state: localState, stamps: {}, tombstones: {} }, remoteDoc);
    knownRef.current = current;
    applyMerged(merged);
    const dirty = !sameDoc(merged, remoteDoc);
    const now = new Date().toISOString();
    saveMeta({ code: c, rev: remote.rev, stamps: merged.stamps, tombstones: merged.tombstones, dirty, lastSyncedAt: now });
    setLastSyncedAt(now);
    setError(null);
    setStatus(dirty ? 'syncing' : 'synced');
    setCode(c);
  }, []);

  const stop = useCallback(async ({ everywhere = false } = {}) => {
    const meta = loadMeta();
    if (meta && everywhere) {
      try {
        await deleteSpace((await keysFor(meta.code)).spaceId);
      } catch (err) {
        throw err instanceof OfflineError ? new SyncError("Couldn't reach the sync server to delete the synced copy. Try again when you're online.") : err;
      }
    }
    clearMeta();
    setCode(null);
    setStatus('off');
    setLastSyncedAt(null);
    setError(null);
  }, []);

  const syncNow = useCallback(() => schedule(0), [schedule]);

  return useMemo(
    () => ({ available: syncAvailable, code, status, lastSyncedAt, error, start, join, stop, syncNow }),
    [code, status, lastSyncedAt, error, start, join, stop, syncNow],
  );
}
