import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CalEvent, Calendar, Occurrence } from '../lib/types';
import { formatDay, formatTime, parseLocal, addDays, toDateKey } from '../lib/dates';
import { describeRecurrence } from '../lib/recurrence';
import { describeRate, payRates, rateFor, shiftPay } from '../lib/pay';
import { isRemote } from '../lib/planning';
import { describeOffset } from '../lib/notifications';
import { Icon } from './Modal';

interface Props {
  occurrence: Occurrence;
  event: CalEvent;
  calendar?: Calendar;
  anchor: DOMRect | null;
  conflictsWith: string[];
  onEdit: () => void;
  onDelete: () => void;
  onDuplicate: () => void;
  onClose: () => void;
}

export function whenText(o: Pick<Occurrence, 'start' | 'end' | 'allDay'>): string {
  if (o.allDay) {
    const last = toDateKey(addDays(parseLocal(o.end), -1));
    return last === o.start.slice(0, 10) ? `${formatDay(o.start)} · All day` : `${formatDay(o.start)} – ${formatDay(last)}`;
  }
  const sameDay = o.start.slice(0, 10) === o.end.slice(0, 10);
  return sameDay ? `${formatDay(o.start)} · ${formatTime(o.start)} – ${formatTime(o.end)}` : `${formatDay(o.start)} ${formatTime(o.start)} – ${formatDay(o.end)} ${formatTime(o.end)}`;
}

/** Google-style quick view shown when an event is clicked (bottom sheet on phones). */
const usd = (n: number) => new Intl.NumberFormat(undefined, { style: 'currency', currency: 'USD', maximumFractionDigits: 2 }).format(n);

export function EventDetails({ occurrence, event, calendar, anchor, conflictsWith, onEdit, onDelete, onDuplicate, onClose }: Props) {
  const rate = rateFor(calendar, event.payRateId);
  const ref = useRef<HTMLDivElement>(null);
  const floating = Boolean(anchor) && window.innerWidth >= 760;
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);

  // Measure in floating mode (hidden), then place beside the clicked event like Google Calendar.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !anchor || !floating) return setPos(null);
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    let left = anchor.right + 8;
    if (left + w > window.innerWidth - 8) left = anchor.left - w - 8;
    if (left < 8) left = Math.max(8, Math.min(window.innerWidth - w - 8, anchor.left));
    const top = Math.max(8, Math.min(window.innerHeight - h - 8, anchor.top));
    setPos({ top, left });
  }, [anchor, floating, occurrence.key]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector('.modal')) return;
      if (e.key === 'Escape') return onClose();
      const typing = e.target instanceof HTMLElement && e.target.closest('input, textarea, select');
      if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
      // preventDefault so the key isn't also typed into the editor's title box.
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        onDelete();
      }
      if (e.key === 'e') {
        e.preventDefault();
        onEdit();
      }
    };
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node) && !(e.target as HTMLElement).closest?.('.fc-event, .modal-backdrop')) onClose();
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onDown);
    ref.current?.querySelector<HTMLElement>('button')?.focus();
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onDown);
    };
  }, [onClose, onDelete, onEdit]);

  return (
    <>
      <div className="sheet-backdrop" onClick={onClose} />
      <div
        ref={ref}
        className={`details${floating ? ' floating' : ' sheet'}`}
        style={floating ? (pos ? { top: pos.top, left: pos.left } : { visibility: 'hidden', top: 0, left: 0 }) : undefined}
        role="dialog"
        aria-label={`Event: ${occurrence.title}`}
      >
        <div className="details-actions">
          <button type="button" className="icon-btn" onClick={onEdit} aria-label="Edit event" title="Edit (e)">
            <Icon name="edit" />
          </button>
          <button type="button" className="icon-btn" onClick={onDuplicate} aria-label="Duplicate event" title="Duplicate">
            <Icon name="copy" />
          </button>
          <button type="button" className="icon-btn" onClick={onDelete} aria-label="Delete event" title="Delete">
            <Icon name="trash" />
          </button>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <Icon name="close" />
          </button>
        </div>
        <div className="details-title">
          <span className="swatch" style={{ background: calendar?.color }} />
          <div>
            <h3>{occurrence.title}</h3>
            <p>{whenText(occurrence)}</p>
            {event.recurrence && <p className="muted">{describeRecurrence(event.recurrence, event.start)}</p>}
          </div>
        </div>
        {conflictsWith.length > 0 && (
          <div className="details-row warning">
            <Icon name="warning" size={18} />
            <span>Overlaps with {conflictsWith.join(', ')}</span>
          </div>
        )}
        {event.location && (
          <div className="details-row">
            <Icon name="place" size={18} />
            <a href={`https://maps.apple.com/?q=${encodeURIComponent(event.location)}`} target="_blank" rel="noreferrer">
              {event.location}
            </a>
          </div>
        )}
        {event.reminderMinutes !== null && (
          <div className="details-row">
            <Icon name="bell" size={18} />
            <span>{event.reminderMinutes === 0 ? 'At start time' : `${describeOffset(event.reminderMinutes)} before`}</span>
          </div>
        )}
        {event.notes && (
          <div className="details-row">
            <Icon name="notes" size={18} />
            <span className="notes">{event.notes}</span>
          </div>
        )}
        <div className="details-row">
          <Icon name="calendar" size={18} />
          <span>
            {calendar?.name ?? 'Unknown calendar'}
            {!occurrence.allDay && (isRemote(event, calendar) ? ' · Remote' : event.attendance === 'in-person' && calendar?.remote ? ' · In person' : '')}
          </span>
        </div>
        {rate && !occurrence.allDay && (
          <div className="details-row">
            <Icon name="pay" size={18} />
            <span>
              {payRates(calendar).length > 1 && `${rate.name || 'Unnamed rate'} · `}
              {describeRate(rate)} · ≈ {usd(shiftPay(rate, occurrence.start, occurrence.end))}
            </span>
          </div>
        )}
      </div>
    </>
  );
}
