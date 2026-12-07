/**
 * In-app notifications.
 *
 * Browsers can only show notifications from a web app while it is running
 * (or via a push server, which ShiftSync intentionally doesn't have). So:
 *  - While ShiftSync is open, this module checks every 30 seconds for due
 *    reminders and shows a system notification + an in-app toast.
 *  - For notifications when the app is closed, users export to their phone's
 *    calendar (see ics.ts), which delivers the alarms natively.
 */
import type { CalEvent, Occurrence } from './types';
import { addMinutes, formatTime, parseLocal } from './dates';
import { expandAll } from './recurrence';

export interface DueReminder {
  occurrence: Occurrence;
  minutesBefore: number;
}

/** Longest reminder offered in the UI (1 week), so we know how far ahead to look. */
const MAX_REMINDER_MINUTES = 7 * 24 * 60;

/**
 * Reminders whose fire time falls in `(since, now]`. Pure, so it is easy to
 * test and safe to call repeatedly: each reminder is returned exactly once
 * as long as successive calls use the previous `now` as `since`.
 */
export function dueReminders(events: CalEvent[], since: Date, now: Date): DueReminder[] {
  const withReminders = events.filter((e) => e.reminderMinutes !== null);
  if (!withReminders.length || now <= since) return [];
  const byId = new Map(withReminders.map((e) => [e.id, e]));
  const occurrences = expandAll(withReminders, since, addMinutes(now, MAX_REMINDER_MINUTES + 1));
  const out: DueReminder[] = [];
  for (const occurrence of occurrences) {
    const minutesBefore = byId.get(occurrence.eventId)!.reminderMinutes!;
    const fireAt = addMinutes(parseLocal(occurrence.start), -minutesBefore);
    if (fireAt > since && fireAt <= now) out.push({ occurrence, minutesBefore });
  }
  return out;
}

export function reminderText(r: DueReminder, calendarName?: string): { title: string; body: string } {
  const when = r.occurrence.allDay ? 'All day' : formatTime(r.occurrence.start);
  const lead = r.minutesBefore === 0 ? 'Now' : `In ${describeOffset(r.minutesBefore)}`;
  return {
    title: r.occurrence.title,
    body: `${lead} · ${when}${calendarName ? ` · ${calendarName}` : ''}`,
  };
}

export function describeOffset(minutes: number): string {
  if (minutes === 0) return 'at start time';
  if (minutes % 10080 === 0) return `${minutes / 10080} week${minutes === 10080 ? '' : 's'}`;
  if (minutes % 1440 === 0) return `${minutes / 1440} day${minutes === 1440 ? '' : 's'}`;
  if (minutes % 60 === 0) return `${minutes / 60} hour${minutes === 60 ? '' : 's'}`;
  return `${minutes} minutes`;
}

export function notificationsSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export async function requestNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (!notificationsSupported()) return 'unsupported';
  if (Notification.permission === 'granted') return 'granted';
  return Notification.requestPermission();
}

/** Show a system notification, preferring the service worker (required on iOS/Android PWAs). */
export async function showSystemNotification(title: string, body: string, tag?: string): Promise<boolean> {
  if (!notificationsSupported() || Notification.permission !== 'granted') return false;
  const options: NotificationOptions = { body, tag, icon: `${import.meta.env.BASE_URL}pwa-192.png` };
  try {
    const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : undefined;
    if (reg) {
      await reg.showNotification(title, options);
      return true;
    }
    new Notification(title, options);
    return true;
  } catch {
    return false;
  }
}
