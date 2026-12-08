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
  /** How this job pays, used for earnings estimates (jobs only). */
  pay?: PayPlan;
  /**
   * Events on this calendar are usually remote (a remote job, online classes…).
   * Each event can override it with `attendance`. Missing = in person.
   * See `isRealConflict` for how this affects overlap warnings.
   */
  remote?: boolean;
  /** Position in the calendar list (lower first). Stored per calendar so reordering syncs. */
  order?: number;
}

/**
 * One way a job pays. A job can have several, e.g. "Tutoring" at $21/hr and
 * "Test prep" at $31/hr; each shift picks one (the first is the default).
 */
export interface PayRate {
  id: string;
  /** Shift type, e.g. "Tutoring", "Lead", "Overnight". */
  name: string;
  /** Dollars, per hour or per shift. */
  amount: number;
  per: 'hour' | 'shift';
}

export type PayPlan =
  /** Paid per shift type: hourly and/or flat per-shift rates. */
  | { type: 'rates'; rates: PayRate[] }
  /** A fixed stipend/salary that doesn't depend on hours worked. */
  | { type: 'stipend'; amount: number; period: 'month' | 'week' };

export type Attendance = 'remote' | 'in-person';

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
  /** Which of the calendar's pay rates applies; missing = the first (default) rate. */
  payRateId?: string;
  /** Remote or in person for this event; missing = the calendar's default. */
  attendance?: Attendance;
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
  payRateId?: string;
  attendance?: Attendance;
}

export interface ChoreTemplate {
  id: string;
  title: string;
  durationMinutes: number;
}

export type CheckInKind = 'plan' | 'today' | 'tomorrow';

/** A scheduled nudge: "plan my week", or a summary of today's / tomorrow's schedule. */
export interface CheckIn {
  id: string;
  kind: CheckInKind;
  /** Days of the week it fires, 0 = Sunday ... 6 = Saturday. */
  days: number[];
  /** `HH:mm`. */
  time: string;
  /** 1 = every week, 2 = every other week, ... (up to 4). */
  everyWeeks: number;
  /** `YYYY-MM-DD`; with `everyWeeks` > 1, the week containing this date is an "on" week. */
  startDate: string;
  enabled: boolean;
}

export interface Settings {
  /** 0 = Sunday, 1 = Monday. */
  weekStartsOn: 0 | 1;
  /** Default reminder for new events, minutes before; null = none. */
  defaultReminderMinutes: number | null;
  /** Show desktop/phone notifications while the app is open. */
  notificationsEnabled: boolean;
  /** Scheduled check-ins; empty = none. Replaces the old fixed Sunday prompt. */
  checkIns: CheckIn[];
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
