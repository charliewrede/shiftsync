/**
 * Core data model for ShiftSync.
 *
 * All date-times are stored as *floating local time* strings in the form
 * `YYYY-MM-DDTHH:mm` (no time zone). A shift at 9:00 stays at 9:00 across
 * daylight-saving changes, which is what people expect from a work schedule.
 * All-day events use the same format with `T00:00`.
 */

/** A "calendar" is one source of events: a job, personal life, errands, etc. */
export interface Calendar {
  id: string;
  name: string;
  /** CSS color, e.g. `#1a73e8`. */
  color: string;
  kind: 'job' | 'personal';
  /** Whether events from this calendar are shown. */
  visible: boolean;
  /** Optional hourly pay rate, used for weekly earnings estimates (jobs only). */
  hourlyRate?: number;
}

export type Frequency = 'daily' | 'weekly' | 'monthly' | 'yearly';

export type RecurrenceEnd =
  | { type: 'never' }
  /** Inclusive last date, `YYYY-MM-DD`. */
  | { type: 'until'; date: string }
  | { type: 'count'; count: number };

export interface Recurrence {
  freq: Frequency;
  /** Repeat every N units (1 = every week, 2 = every other week, ...). */
  interval: number;
  /** For weekly rules: days of the week, 0 = Sunday ... 6 = Saturday. */
  byWeekday?: number[];
  end: RecurrenceEnd;
}

export interface CalEvent {
  id: string;
  calendarId: string;
  title: string;
  /** Local start, `YYYY-MM-DDTHH:mm`. */
  start: string;
  /** Local end (exclusive), `YYYY-MM-DDTHH:mm`. For all-day events, midnight of the day after. */
  end: string;
  allDay: boolean;
  location?: string;
  notes?: string;
  /** Minutes before start to remind; `null` = no reminder. */
  reminderMinutes: number | null;
  recurrence?: Recurrence;
  /** Occurrence starts (`YYYY-MM-DDTHH:mm`) removed from a recurring series. */
  exdates?: string[];
  /** Incremented on each edit; used as the iCalendar SEQUENCE. */
  sequence: number;
  createdAt: string;
  updatedAt: string;
}

/** One concrete occurrence of an event (a recurring event expands into many). */
export interface Occurrence {
  /** `${eventId}::${start}` — unique per occurrence. */
  key: string;
  eventId: string;
  calendarId: string;
  title: string;
  start: string;
  end: string;
  allDay: boolean;
  isRecurring: boolean;
}

export interface ChoreTemplate {
  id: string;
  title: string;
  durationMinutes: number;
}

export interface Settings {
  /** 0 = Sunday, 1 = Monday. */
  weekStartsOn: 0 | 1;
  /** Default reminder for new events, minutes before; null = none. */
  defaultReminderMinutes: number | null;
  /** Show desktop/phone notifications while the app is open. */
  notificationsEnabled: boolean;
  sundayPrompt: {
    enabled: boolean;
    /** `HH:mm`, when the Sunday "plan your week" reminder fires. */
    time: string;
  };
  /** Earliest / latest time auto-scheduled chores may be placed, `HH:mm`. */
  choreWindow: { start: string; end: string };
  /** Minutes of breathing room kept around shifts when placing chores. */
  choreBufferMinutes: number;
  choreTemplates: ChoreTemplate[];
  /** Week-start date (`YYYY-MM-DD`) of the last week completed in the planner. */
  lastPlannedWeek?: string;
  /** ISO timestamp of the last calendar (.ics) export. */
  lastExportAt?: string;
}

export interface AppState {
  /** Schema version, for future migrations. */
  version: 1;
  calendars: Calendar[];
  events: CalEvent[];
  settings: Settings;
}
