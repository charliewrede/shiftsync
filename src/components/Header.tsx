import { useMemo, useRef, useState } from 'react';
import type { CalEvent, Calendar } from '../lib/types';
import { expandAll } from '../lib/recurrence';
import { addDays, formatDay, formatTime } from '../lib/dates';
import { Icon } from './Modal';

export type ViewName = 'timeGridDay' | 'timeGridThreeDay' | 'timeGridWeek' | 'dayGridMonth' | 'listWeek';

interface Props {
  title: string;
  view: ViewName;
  isMobile: boolean;
  events: CalEvent[];
  calendars: Calendar[];
  onToggleSidebar: () => void;
  onToday: () => void;
  onPrev: () => void;
  onNext: () => void;
  onView: (v: ViewName) => void;
  onPlan: () => void;
  onSettings: () => void;
  onShortcuts: () => void;
  onJumpTo: (start: string) => void;
}

const VIEWS: { id: ViewName; label: string; key: string; mobile?: boolean; desktop?: boolean }[] = [
  { id: 'timeGridDay', label: 'Day', key: 'D' },
  { id: 'timeGridThreeDay', label: '3 days', key: 'X', mobile: true },
  { id: 'timeGridWeek', label: 'Week', key: 'W', desktop: true },
  { id: 'dayGridMonth', label: 'Month', key: 'M' },
  { id: 'listWeek', label: 'Schedule', key: 'A' },
];

export function Header(p: Props) {
  const views = VIEWS.filter((v) => (p.isMobile ? !v.desktop : !v.mobile) || v.id === p.view);
  return (
    <header className="topbar">
      <button type="button" className="icon-btn" onClick={p.onToggleSidebar} aria-label="Toggle sidebar">
        <Icon name="menu" />
      </button>
      <div className="brand">
        <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" width={32} height={32} />
        <span>ShiftSync</span>
      </div>
      <button type="button" className="btn btn-outline today-btn" onClick={p.onToday} title="Today (t)">
        Today
      </button>
      <div className="nav-arrows">
        <button type="button" className="icon-btn" onClick={p.onPrev} aria-label="Previous" title="Previous (k / ←)">
          <Icon name="left" />
        </button>
        <button type="button" className="icon-btn" onClick={p.onNext} aria-label="Next" title="Next (j / →)">
          <Icon name="right" />
        </button>
      </div>
      <h1 className="range-title">{p.title}</h1>
      <span className="spacer" />
      <SearchBox events={p.events} calendars={p.calendars} onPick={p.onJumpTo} />
      <select className="view-select" value={p.view} onChange={(e) => p.onView(e.target.value as ViewName)} aria-label="View">
        {views.map((v) => (
          <option key={v.id} value={v.id}>
            {v.label}
          </option>
        ))}
      </select>
      <button type="button" className="btn btn-primary plan-btn" onClick={p.onPlan} title="Plan my week (p)">
        <Icon name="sparkle" size={18} />
        <span>Plan week</span>
      </button>
      <button type="button" className="icon-btn hide-mobile" onClick={p.onShortcuts} aria-label="Keyboard shortcuts" title="Keyboard shortcuts (?)">
        <Icon name="keyboard" />
      </button>
      <button type="button" className="icon-btn hide-mobile" onClick={p.onSettings} aria-label="Settings" title="Settings">
        <Icon name="settings" />
      </button>
    </header>
  );
}

function SearchBox({ events, calendars, onPick }: { events: CalEvent[]; calendars: Calendar[]; onPick: (start: string) => void }) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const colors = useMemo(() => new Map(calendars.map((c) => [c.id, c.color])), [calendars]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q.length < 2) return [];
    const matching = events.filter((e) => [e.title, e.location, e.notes].some((f) => f?.toLowerCase().includes(q)));
    const now = new Date();
    // Upcoming first (next year), then recent past.
    const upcoming = expandAll(matching, now, addDays(now, 365));
    const past = expandAll(matching, addDays(now, -90), now).reverse();
    return [...upcoming, ...past].slice(0, 8);
  }, [query, events]);

  return (
    <div className="search">
      <Icon name="search" size={18} />
      <input
        ref={inputRef}
        id="search-input"
        type="search"
        placeholder="Search"
        aria-label="Search events"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            setQuery('');
            inputRef.current?.blur();
          }
          if (e.key === 'Enter' && results[0]) {
            onPick(results[0].start);
            inputRef.current?.blur();
          }
        }}
      />
      {open && query.trim().length >= 2 && (
        <ul className="search-results" role="listbox">
          {results.length === 0 && <li className="muted">No matching events</li>}
          {results.map((r) => (
            <li key={r.key}>
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => { onPick(r.start); setOpen(false); inputRef.current?.blur(); }}>
                <span className="dot" style={{ background: colors.get(r.calendarId) }} />
                <span className="grow">{r.title}</span>
                <span className="muted small">
                  {formatDay(r.start)}
                  {!r.allDay && ` · ${formatTime(r.start)}`}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
