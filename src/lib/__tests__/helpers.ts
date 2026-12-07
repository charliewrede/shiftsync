import type { CalEvent } from '../types';

export function makeEvent(overrides: Partial<CalEvent> = {}): CalEvent {
  return {
    id: 'e1',
    calendarId: 'job-1',
    title: 'Shift',
    start: '2026-12-07T09:00',
    end: '2026-12-07T17:00',
    allDay: false,
    reminderMinutes: null,
    sequence: 0,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

/** Local Date from `YYYY-MM-DD[THH:mm]`. */
export const d = (s: string) => {
  const [date, time = '00:00'] = s.split('T');
  const [y, m, day] = date!.split('-').map(Number);
  const [h, mi] = time.split(':').map(Number);
  return new Date(y!, m! - 1, day!, h!, mi!);
};
