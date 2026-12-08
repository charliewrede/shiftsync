/**
 * Persistence. Everything lives in the browser's localStorage on the user's
 * own device — there is no server and no account. Backups are plain JSON
 * files the user can download and restore (e.g. to move from laptop to phone).
 */
import type { AppState, CalEvent, Calendar, CheckIn, ChoreTemplate, PayPlan, PayRate, Settings } from './types';
import { uid } from './dates';
import { defaultCheckIns } from './checkins';

export const STORAGE_KEY = 'shiftsync:v1';

/** The first palette color no calendar uses yet (cycles once all are taken). */
export function nextColor(calendars: Pick<Calendar, 'color'>[]): string {
  const used = new Set(calendars.map((c) => c.color.toLowerCase()));
  return PALETTE.find((p) => !used.has(p)) ?? PALETTE[calendars.length % PALETTE.length]!;
}

/** Google Calendar–style palette, chosen to stay distinct for color-blind users. */
export const PALETTE = ['#039be5', '#e67c73', '#33b679', '#8e24aa', '#f6bf26', '#f4511e', '#3f51b5', '#0b8043', '#d50000', '#616161'];

export const DEFAULT_CHORES: ChoreTemplate[] = [
  { id: 'laundry', title: 'Laundry', durationMinutes: 90 },
  { id: 'groceries', title: 'Groceries', durationMinutes: 60 },
  { id: 'meal-prep', title: 'Meal prep', durationMinutes: 60 },
  { id: 'clean', title: 'Clean room', durationMinutes: 30 },
];

export function defaultSettings(): Settings {
  return {
    weekStartsOn: 1,
    defaultReminderMinutes: 60,
    notificationsEnabled: false,
    checkIns: defaultCheckIns(),
    choreWindow: { start: '08:00', end: '21:00' },
    choreBufferMinutes: 30,
    choreTemplates: DEFAULT_CHORES.map((c) => ({ ...c })),
  };
}

export function defaultCalendars(): Calendar[] {
  return [
    { id: 'job-1', name: 'Job 1', color: PALETTE[0]!, kind: 'job', visible: true },
    { id: 'job-2', name: 'Job 2', color: PALETTE[1]!, kind: 'job', visible: true },
    { id: 'job-3', name: 'Job 3', color: PALETTE[2]!, kind: 'job', visible: true },
    { id: 'personal', name: 'Personal', color: PALETTE[3]!, kind: 'personal', visible: true },
    { id: 'errands', name: 'Errands & chores', color: PALETTE[4]!, kind: 'personal', visible: true },
  ];
}

export function defaultState(): AppState {
  return { version: 1, calendars: defaultCalendars(), events: [], settings: defaultSettings() };
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const LOCAL_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

function normalizeCalendar(raw: unknown, i: number): Calendar | null {
  if (!isObj(raw) || typeof raw.id !== 'string' || typeof raw.name !== 'string') return null;
  const cal: Calendar = {
    id: raw.id,
    name: raw.name,
    color: typeof raw.color === 'string' ? raw.color : PALETTE[i % PALETTE.length]!,
    kind: raw.kind === 'job' ? 'job' : 'personal',
    visible: raw.visible !== false,
  };
  if (raw.remote === true) cal.remote = true;
  if (typeof raw.order === 'number' && Number.isFinite(raw.order)) cal.order = raw.order;
  const pay = normalizePay(raw.pay);
  if (pay) cal.pay = pay;
  // Before pay plans, a job had a single `hourlyRate`.
  else if (typeof raw.hourlyRate === 'number' && raw.hourlyRate > 0) cal.pay = { type: 'rates', rates: [{ id: 'standard', name: 'Standard', amount: raw.hourlyRate, per: 'hour' }] };
  return cal;
}

const money = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0);

function normalizePay(raw: unknown): PayPlan | null {
  if (!isObj(raw)) return null;
  if (raw.type === 'stipend') return { type: 'stipend', amount: money(raw.amount), period: raw.period === 'week' ? 'week' : 'month' };
  if (raw.type !== 'rates' || !Array.isArray(raw.rates)) return null;
  const seen = new Set<string>();
  const rates: PayRate[] = [];
  for (const r of raw.rates) {
    if (!isObj(r) || typeof r.id !== 'string' || seen.has(r.id)) continue;
    seen.add(r.id);
    rates.push({ id: r.id, name: typeof r.name === 'string' ? r.name : 'Rate', amount: money(r.amount), per: r.per === 'shift' ? 'shift' : 'hour' });
  }
  return { type: 'rates', rates };
}

function normalizeEvent(raw: unknown, calendarIds: Set<string>): CalEvent | null {
  if (!isObj(raw)) return null;
  const { id, calendarId, title, start, end } = raw;
  if (typeof id !== 'string' || typeof calendarId !== 'string' || !calendarIds.has(calendarId)) return null;
  if (typeof start !== 'string' || typeof end !== 'string' || !LOCAL_RE.test(start) || !LOCAL_RE.test(end)) return null;
  const now = new Date().toISOString();
  const event: CalEvent = {
    id,
    calendarId,
    title: typeof title === 'string' && title.trim() ? title : '(No title)',
    start,
    end: end >= start ? end : start,
    allDay: raw.allDay === true,
    reminderMinutes: typeof raw.reminderMinutes === 'number' ? raw.reminderMinutes : null,
    sequence: typeof raw.sequence === 'number' ? raw.sequence : 0,
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : now,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : now,
  };
  if (typeof raw.location === 'string' && raw.location) event.location = raw.location;
  if (typeof raw.notes === 'string' && raw.notes) event.notes = raw.notes;
  if (typeof raw.payRateId === 'string' && raw.payRateId) event.payRateId = raw.payRateId;
  if (raw.attendance === 'remote' || raw.attendance === 'in-person') event.attendance = raw.attendance;
  if (Array.isArray(raw.exdates)) event.exdates = raw.exdates.filter((x): x is string => typeof x === 'string' && LOCAL_RE.test(x));
  const r = raw.recurrence;
  if (isObj(r) && ['daily', 'weekly', 'monthly', 'yearly'].includes(r.freq as string)) {
    const endRaw = isObj(r.end) ? r.end : { type: 'never' };
    let recEnd: NonNullable<CalEvent['recurrence']>['end'] = { type: 'never' };
    if (endRaw.type === 'until' && typeof endRaw.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(endRaw.date)) recEnd = { type: 'until', date: endRaw.date };
    if (endRaw.type === 'count' && typeof endRaw.count === 'number' && endRaw.count >= 1) recEnd = { type: 'count', count: Math.floor(endRaw.count) };
    event.recurrence = {
      freq: r.freq as NonNullable<CalEvent['recurrence']>['freq'],
      interval: typeof r.interval === 'number' && r.interval >= 1 ? Math.floor(r.interval) : 1,
      end: recEnd,
    };
    if (Array.isArray(r.byWeekday)) event.recurrence.byWeekday = r.byWeekday.filter((d): d is number => Number.isInteger(d) && d >= 0 && d <= 6);
  }
  return event;
}

/**
 * Validate and repair untrusted data (from localStorage or an imported
 * backup). Unknown fields are dropped; invalid events are skipped.
 */
export function normalizeState(raw: unknown): AppState {
  const base = defaultState();
  if (!isObj(raw)) return base;
  const calendars = Array.isArray(raw.calendars)
    ? raw.calendars.map(normalizeCalendar).filter((c): c is Calendar => c !== null)
    : [];
  // Stable sort by the user's chosen order; calendars without one keep their place at the end.
  const sorted = calendars.map((c, i) => ({ c, i })).sort((a, b) => (a.c.order ?? Infinity) - (b.c.order ?? Infinity) || a.i - b.i).map((x) => x.c);
  const finalCalendars = sorted.length ? sorted : base.calendars;
  const ids = new Set(finalCalendars.map((c) => c.id));
  const events = Array.isArray(raw.events) ? raw.events.map((e) => normalizeEvent(e, ids)).filter((e): e is CalEvent => e !== null) : [];
  const s = isObj(raw.settings) ? raw.settings : {};
  const d = base.settings;
  const time = (v: unknown, fallback: string) => (typeof v === 'string' && /^\d{2}:\d{2}$/.test(v) ? v : fallback);
  const sp = isObj(s.sundayPrompt) ? s.sundayPrompt : {};
  const cw = isObj(s.choreWindow) ? s.choreWindow : {};
  const settings: Settings = {
    weekStartsOn: s.weekStartsOn === 0 ? 0 : 1,
    defaultReminderMinutes: s.defaultReminderMinutes === null ? null : typeof s.defaultReminderMinutes === 'number' ? s.defaultReminderMinutes : d.defaultReminderMinutes,
    notificationsEnabled: s.notificationsEnabled === true,
    // Before check-ins there was one fixed Sunday prompt; carry its time and on/off over.
    checkIns: Array.isArray(s.checkIns) ? normalizeCheckIns(s.checkIns) : defaultCheckIns(time(sp.time, '18:00'), sp.enabled !== false),
    choreWindow: { start: time(cw.start, d.choreWindow.start), end: time(cw.end, d.choreWindow.end) },
    choreBufferMinutes: typeof s.choreBufferMinutes === 'number' && s.choreBufferMinutes >= 0 ? s.choreBufferMinutes : d.choreBufferMinutes,
    choreTemplates: Array.isArray(s.choreTemplates)
      ? s.choreTemplates
          .filter((c): c is ChoreTemplate => isObj(c) && typeof c.title === 'string' && typeof c.durationMinutes === 'number')
          .map((c) => ({ id: typeof c.id === 'string' ? c.id : uid(), title: c.title, durationMinutes: Math.max(5, c.durationMinutes) }))
      : d.choreTemplates,
  };
  if (typeof s.lastPlannedWeek === 'string') settings.lastPlannedWeek = s.lastPlannedWeek;
  if (typeof s.lastExportAt === 'string') settings.lastExportAt = s.lastExportAt;
  return { version: 1, calendars: finalCalendars, events, settings };
}

function normalizeCheckIns(list: unknown[]): CheckIn[] {
  const seen = new Set<string>();
  const out: CheckIn[] = [];
  for (const raw of list) {
    if (!isObj(raw) || typeof raw.id !== 'string' || seen.has(raw.id)) continue;
    if (typeof raw.time !== 'string' || !/^\d{2}:\d{2}$/.test(raw.time)) continue;
    seen.add(raw.id);
    out.push({
      id: raw.id,
      kind: raw.kind === 'plan' || raw.kind === 'tomorrow' ? raw.kind : 'today',
      days: Array.isArray(raw.days) ? [...new Set(raw.days.filter((d): d is number => Number.isInteger(d) && d >= 0 && d <= 6))].sort() : [],
      time: raw.time,
      everyWeeks: typeof raw.everyWeeks === 'number' && raw.everyWeeks >= 1 ? Math.min(4, Math.floor(raw.everyWeeks)) : 1,
      startDate: typeof raw.startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.startDate) ? raw.startDate : '2026-01-04',
      enabled: raw.enabled !== false,
    });
  }
  return out;
}

/** Returns saved state, or `null` on first run. */
export function loadState(storage: Pick<Storage, 'getItem'> = localStorage): AppState | null {
  try {
    const text = storage.getItem(STORAGE_KEY);
    if (!text) return null;
    return normalizeState(JSON.parse(text));
  } catch {
    return null;
  }
}

export function saveState(state: AppState, storage: Pick<Storage, 'setItem'> = localStorage): void {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (err) {
    console.error('ShiftSync: could not save to localStorage', err);
  }
}

export function serializeBackup(state: AppState): string {
  return JSON.stringify({ app: 'shiftsync', exportedAt: new Date().toISOString(), ...state }, null, 2);
}

export function parseBackup(text: string): AppState {
  const raw: unknown = JSON.parse(text);
  if (!isObj(raw) || !Array.isArray(raw.calendars) || !Array.isArray(raw.events)) {
    throw new Error('This file is not a ShiftSync backup.');
  }
  return normalizeState(raw);
}
