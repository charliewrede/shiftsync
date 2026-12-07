/**
 * Demo data so visitors (and screenshots) can see ShiftSync with a realistic
 * week: three part-time jobs, a deliberate double-booking, and some errands.
 */
import type { AppState, CalEvent, Calendar } from './types';
import { addDays, startOfWeek, toDateKey } from './dates';
import { createEvent, type EventDraft } from './editing';
import { defaultSettings, PALETTE } from './storage';

export function sampleState(now = new Date()): AppState {
  const settings = { ...defaultSettings(), weekStartsOn: 1 as const };
  const monday = startOfWeek(now, 1);
  const day = (offset: number) => toDateKey(addDays(monday, offset));
  const calendars: Calendar[] = [
    { id: 'job-1', name: 'Campus Café', color: PALETTE[0]!, kind: 'job', visible: true, pay: { type: 'rates', rates: [{ id: 'std', name: 'Barista', amount: 16, per: 'hour' }] } },
    { id: 'job-2', name: 'Bike Shop', color: PALETTE[1]!, kind: 'job', visible: true, pay: { type: 'rates', rates: [{ id: 'std', name: 'Standard', amount: 18, per: 'hour' }] } },
    { id: 'job-3', name: 'Tutoring', color: PALETTE[2]!, kind: 'job', visible: true,
      pay: { type: 'rates', rates: [{ id: 'tutoring', name: 'Tutoring', amount: 21, per: 'hour' }, { id: 'test-prep', name: 'Test prep', amount: 31, per: 'hour' }] } },
    { id: 'personal', name: 'Personal', color: PALETTE[3]!, kind: 'personal', visible: true },
    { id: 'errands', name: 'Errands & chores', color: PALETTE[4]!, kind: 'personal', visible: true },
  ];
  const ev = (d: Partial<EventDraft> & Pick<EventDraft, 'calendarId' | 'title' | 'start' | 'end'>, id: string): CalEvent =>
    createEvent({ allDay: false, reminderMinutes: 60, ...d }, now.toISOString(), `sample-${id}`);

  const events: CalEvent[] = [
    ev({ calendarId: 'job-1', title: 'Opening shift', start: `${day(0)}T07:00`, end: `${day(0)}T11:30`, location: 'Student Union', recurrence: { freq: 'weekly', interval: 1, byWeekday: [1, 3, 5], end: { type: 'never' } } }, 'cafe'),
    ev({ calendarId: 'job-2', title: 'Repairs counter', start: `${day(1)}T13:00`, end: `${day(1)}T19:00`, recurrence: { freq: 'weekly', interval: 1, byWeekday: [2, 4], end: { type: 'never' } } }, 'bike'),
    ev({ calendarId: 'job-2', title: 'Saturday sales', start: `${day(5)}T10:00`, end: `${day(5)}T16:00` }, 'bike-sat'),
    ev({ calendarId: 'job-3', title: 'Calculus tutoring', start: `${day(2)}T10:00`, end: `${day(2)}T12:00`, location: 'Library, room 204', recurrence: { freq: 'weekly', interval: 1, end: { type: 'never' } } }, 'tutor'),
    ev({ calendarId: 'job-3', title: 'SAT prep group', start: `${day(6)}T15:00`, end: `${day(6)}T17:00`, payRateId: 'test-prep', recurrence: { freq: 'weekly', interval: 2, end: { type: 'never' } } }, 'tutor-sat'),
    ev({ calendarId: 'personal', title: 'Gym', start: `${day(0)}T19:30`, end: `${day(0)}T20:30`, reminderMinutes: 30, recurrence: { freq: 'weekly', interval: 1, byWeekday: [1, 4], end: { type: 'never' } } }, 'gym'),
    ev({ calendarId: 'errands', title: 'Groceries', start: `${day(1)}T20:00`, end: `${day(1)}T21:00`, reminderMinutes: 30 }, 'groceries'),
    ev({ calendarId: 'errands', title: 'Laundry', start: `${day(6)}T10:00`, end: `${day(6)}T11:30`, reminderMinutes: 15 }, 'laundry'),
    ev({ calendarId: 'personal', title: 'Rent due', start: `${day(4)}T00:00`, end: `${day(5)}T00:00`, allDay: true, reminderMinutes: 1440, recurrence: { freq: 'monthly', interval: 1, end: { type: 'never' } } }, 'rent'),
  ];
  return { version: 1, calendars, events, settings };
}
