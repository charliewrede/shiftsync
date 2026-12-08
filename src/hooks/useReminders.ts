/**
 * While ShiftSync is open, check every 30 seconds (and whenever the tab
 * becomes visible again) for due event reminders and check-ins.
 */
import { useEffect, useRef } from 'react';
import type { AppState, CheckIn } from '../lib/types';
import { dueReminders, reminderText, showSystemNotification } from '../lib/notifications';
import { toDateKey } from '../lib/dates';
import { checkInMessage, dueCheckIns, type CheckInMessage } from '../lib/checkins';

const LAST_CHECK_KEY = 'shiftsync:lastReminderCheck';
/** Which check-ins already fired today: `{ [id]: 'YYYY-MM-DD' }`. */
const CHECKIN_KEY = 'shiftsync:checkInsFired';
/** On launch, catch up on reminders missed in at most this window. */
const CATCH_UP_MS = 10 * 60 * 1000;
const INTERVAL_MS = 30 * 1000;

export interface ReminderCallbacks {
  /** In-app toast. */
  onReminder: (title: string, body: string) => void;
  /** A check-in fired. */
  onCheckIn: (checkIn: CheckIn, message: CheckInMessage) => void;
}

function firedToday(): Record<string, string> {
  try {
    const v = JSON.parse(localStorage.getItem(CHECKIN_KEY) ?? '{}') as unknown;
    return typeof v === 'object' && v !== null ? (v as Record<string, string>) : {};
  } catch {
    return {};
  }
}

/** Check-ins due now that haven't fired today, with what each should say. */
export function pendingCheckIns(state: AppState, now: Date, fired: Record<string, string>): { checkIn: CheckIn; message: CheckInMessage | null }[] {
  const today = toDateKey(now);
  return dueCheckIns(state.settings.checkIns, now, state.settings.weekStartsOn)
    .filter((c) => fired[c.id] !== today)
    .map((checkIn) => ({ checkIn, message: checkInMessage(checkIn, state, now) }));
}

export function useReminders(state: AppState, enabled: boolean, callbacks: ReminderCallbacks): void {
  // Refs so the interval always sees the latest state without restarting.
  const stateRef = useRef(state);
  const cbRef = useRef(callbacks);
  stateRef.current = state;
  cbRef.current = callbacks;

  useEffect(() => {
    if (!enabled) return;

    const check = () => {
      const now = new Date();
      const stored = Number(localStorage.getItem(LAST_CHECK_KEY));
      const since = new Date(Math.max(Number.isFinite(stored) && stored > 0 ? stored : 0, now.getTime() - CATCH_UP_MS));
      localStorage.setItem(LAST_CHECK_KEY, String(now.getTime()));

      const s = stateRef.current;
      const calendarName = new Map(s.calendars.map((c) => [c.id, c.name]));
      for (const r of dueReminders(s.events, since, now)) {
        const { title, body } = reminderText(r, calendarName.get(r.occurrence.calendarId));
        cbRef.current.onReminder(title, body);
        if (s.settings.notificationsEnabled) void showSystemNotification(title, body, r.occurrence.key);
      }

      const today = toDateKey(now);
      const fired = firedToday();
      const pending = pendingCheckIns(s, now, fired);
      if (pending.length) {
        // Forget other days, then mark these as done for today (even if there's nothing to say).
        const next = Object.fromEntries(Object.entries(fired).filter(([, day]) => day === today));
        for (const { checkIn, message } of pending) {
          next[checkIn.id] = today;
          if (!message) continue;
          cbRef.current.onCheckIn(checkIn, message);
          if (s.settings.notificationsEnabled) void showSystemNotification(message.title, message.body, `checkin-${checkIn.id}-${today}`);
        }
        localStorage.setItem(CHECKIN_KEY, JSON.stringify(next));
      }
    };

    check();
    const id = window.setInterval(check, INTERVAL_MS);
    const onVisible = () => document.visibilityState === 'visible' && check();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [enabled]);
}
