/**
 * While ShiftSync is open, check every 30 seconds (and whenever the tab
 * becomes visible again) for due reminders and the Sunday planning prompt.
 */
import { useEffect, useRef } from 'react';
import type { AppState } from '../lib/types';
import { dueReminders, reminderText, showSystemNotification } from '../lib/notifications';
import { planningWeekStart, timeToMinutes, toDateKey } from '../lib/dates';

const LAST_CHECK_KEY = 'shiftsync:lastReminderCheck';
const SUNDAY_KEY = 'shiftsync:sundayNotified';
/** On launch, catch up on reminders missed in at most this window. */
const CATCH_UP_MS = 10 * 60 * 1000;
const INTERVAL_MS = 30 * 1000;

export interface ReminderCallbacks {
  /** In-app toast. */
  onReminder: (title: string, body: string) => void;
  onSundayPrompt: () => void;
}

export function isSundayPromptDue(state: AppState, now: Date): boolean {
  const { sundayPrompt, lastPlannedWeek, weekStartsOn } = state.settings;
  if (!sundayPrompt.enabled || now.getDay() !== 0) return false;
  if (lastPlannedWeek === toDateKey(planningWeekStart(now, weekStartsOn))) return false;
  return now.getHours() * 60 + now.getMinutes() >= timeToMinutes(sundayPrompt.time);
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
      if (isSundayPromptDue(s, now) && localStorage.getItem(SUNDAY_KEY) !== today) {
        localStorage.setItem(SUNDAY_KEY, today);
        cbRef.current.onSundayPrompt();
        if (s.settings.notificationsEnabled) {
          void showSystemNotification('Plan your week', 'Add your shifts and fit in errands for the week ahead.', `sunday-${today}`);
        }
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
