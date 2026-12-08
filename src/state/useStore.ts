/**
 * App state: a single `AppState` object persisted to localStorage on every
 * change, synced across open tabs, with one level of undo for destructive
 * actions.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AppState, CalEvent, Calendar, Settings } from '../lib/types';
import { defaultState, loadState, saveState, STORAGE_KEY } from '../lib/storage';
import { applyDelete, applyEdit, createEvent, type EventDraft, type Scope } from '../lib/editing';
import { uid } from '../lib/dates';

export interface Store {
  state: AppState;
  /** True until the user finishes (or skips) onboarding on this device. */
  isFirstRun: boolean;
  finishOnboarding: () => void;
  addEvent: (draft: EventDraft) => CalEvent;
  addEvents: (drafts: EventDraft[]) => void;
  editEvent: (eventId: string, occurrenceStart: string | null, draft: EventDraft, scope: Scope) => void;
  deleteEvent: (eventId: string, occurrenceStart: string | null, scope: Scope) => void;
  updateCalendar: (id: string, patch: Partial<Calendar>) => void;
  addCalendar: (calendar: Omit<Calendar, 'id'>) => void;
  deleteCalendar: (id: string) => void;
  updateSettings: (patch: Partial<Settings>) => void;
  replaceState: (next: AppState) => void;
  /** Apply a copy merged from another device (not undoable; clears undo). */
  applyRemote: (next: AppState) => void;
  /** Restore the state from before the last undoable action. */
  undo: () => boolean;
  canUndo: boolean;
}

export function useStore(): Store {
  const [isFirstRun, setFirstRun] = useState(() => loadState() === null);
  const [state, setState] = useState<AppState>(() => loadState() ?? defaultState());
  const undoRef = useRef<AppState | null>(null);
  const [canUndo, setCanUndo] = useState(false);
  const skipSave = useRef(false);

  // Persist (after onboarding — until then, nothing is written).
  useEffect(() => {
    if (skipSave.current) {
      skipSave.current = false;
      return;
    }
    if (!isFirstRun) saveState(state);
  }, [state, isFirstRun]);

  // Keep multiple open tabs in sync.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== STORAGE_KEY || !e.newValue) return;
      const next = loadState();
      if (next) {
        skipSave.current = true;
        setState(next);
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const commit = useCallback((updater: (s: AppState) => AppState, undoable = false) => {
    setState((prev) => {
      if (undoable) undoRef.current = prev;
      return updater(prev);
    });
    if (undoable) setCanUndo(true);
  }, []);

  const now = () => new Date().toISOString();

  const addEvent = useCallback(
    (draft: EventDraft) => {
      const event = createEvent(draft, now(), uid());
      commit((s) => ({ ...s, events: [...s.events, event] }));
      return event;
    },
    [commit],
  );

  const addEvents = useCallback(
    (drafts: EventDraft[]) => {
      const t = now();
      commit((s) => ({ ...s, events: [...s.events, ...drafts.map((d) => createEvent(d, t, uid()))] }), true);
    },
    [commit],
  );

  const editEvent = useCallback<Store['editEvent']>(
    (eventId, occurrenceStart, draft, scope) => commit((s) => ({ ...s, events: applyEdit(s.events, eventId, occurrenceStart, draft, scope, now()) }), true),
    [commit],
  );

  const deleteEvent = useCallback<Store['deleteEvent']>(
    (eventId, occurrenceStart, scope) => commit((s) => ({ ...s, events: applyDelete(s.events, eventId, occurrenceStart, scope, now()) }), true),
    [commit],
  );

  const updateCalendar = useCallback<Store['updateCalendar']>(
    (id, patch) => commit((s) => ({ ...s, calendars: s.calendars.map((c) => (c.id === id ? { ...c, ...patch } : c)) })),
    [commit],
  );

  const addCalendar = useCallback<Store['addCalendar']>(
    (calendar) => commit((s) => ({ ...s, calendars: [...s.calendars, { ...calendar, id: uid() }] })),
    [commit],
  );

  const deleteCalendar = useCallback<Store['deleteCalendar']>(
    (id) =>
      commit(
        (s) => ({ ...s, calendars: s.calendars.filter((c) => c.id !== id), events: s.events.filter((e) => e.calendarId !== id) }),
        true,
      ),
    [commit],
  );

  const updateSettings = useCallback<Store['updateSettings']>(
    (patch) => commit((s) => ({ ...s, settings: { ...s.settings, ...patch } })),
    [commit],
  );

  const replaceState = useCallback((next: AppState) => commit(() => next, true), [commit]);

  const applyRemote = useCallback((next: AppState) => {
    undoRef.current = null;
    setCanUndo(false);
    setState(next);
  }, []);

  const undo = useCallback(() => {
    const prev = undoRef.current;
    if (!prev) return false;
    undoRef.current = null;
    setCanUndo(false);
    setState(prev);
    return true;
  }, []);

  const finishOnboarding = useCallback(() => setFirstRun(false), []);

  return useMemo(
    () => ({ state, isFirstRun, finishOnboarding, addEvent, addEvents, editEvent, deleteEvent, updateCalendar, addCalendar, deleteCalendar, updateSettings, replaceState, applyRemote, undo, canUndo }),
    [state, isFirstRun, finishOnboarding, addEvent, addEvents, editEvent, deleteEvent, updateCalendar, addCalendar, deleteCalendar, updateSettings, replaceState, applyRemote, undo, canUndo],
  );
}
