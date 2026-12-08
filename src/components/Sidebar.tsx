import type { Calendar } from '../lib/types';
import type { CalendarTotal, Conflict } from '../lib/planning';
import { formatDay, formatDuration, formatTime } from '../lib/dates';
import { MiniMonth } from './MiniMonth';
import { Icon } from './Modal';
import type { Sync } from '../state/useSync';
import { syncLabel } from './SyncSettings';

interface Props {
  open: boolean;
  calendars: Calendar[];
  selectedDate: Date;
  weekStartsOn: 0 | 1;
  busyDays: Set<string>;
  weekTotals: CalendarTotal[];
  weekConflicts: Conflict[];
  weekLabel: string;
  plannedThisWeek: boolean;
  onCreate: () => void;
  onSelectDate: (d: Date) => void;
  onMiniMonthChange: (firstOfMonth: Date) => void;
  onToggleCalendar: (id: string, visible: boolean) => void;
  onOnlyCalendar: (id: string) => void;
  onPlan: () => void;
  onExport: () => void;
  onManageCalendars: () => void;
  onAddCalendar: () => void;
  sync: Sync;
  onSync: () => void;
  onSettings: () => void;
  onJumpTo: (start: string) => void;
}

const money = new Intl.NumberFormat(undefined, { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });

export function Sidebar(p: Props) {
  const jobTotals = p.weekTotals.filter((t) => t.calendar.kind === 'job');
  const totalMinutes = jobTotals.reduce((s, t) => s + t.minutes, 0);
  const totalEarnings = jobTotals.reduce((s, t) => s + (t.earnings ?? 0), 0);

  return (
    <aside className={`sidebar${p.open ? ' open' : ''}`} aria-label="Sidebar">
      <button type="button" className="create-btn" onClick={p.onCreate}>
        <Icon name="plus" size={24} />
        <span>Create</span>
      </button>

      <MiniMonth selected={p.selectedDate} weekStartsOn={p.weekStartsOn} busyDays={p.busyDays} onSelect={p.onSelectDate} onMonthChange={p.onMiniMonthChange} />

      <section className="side-section">
        <div className="side-heading">
          <h2>My calendars</h2>
          <button type="button" className="icon-btn small" onClick={p.onManageCalendars} aria-label="Manage calendars" title="Manage calendars">
            <Icon name="settings" size={18} />
          </button>
        </div>
        <ul className="calendar-list">
          {p.calendars.map((c) => (
            <li key={c.id}>
              <label title="Click to show/hide. Double-click to show only this calendar." onDoubleClick={(e) => { e.preventDefault(); p.onOnlyCalendar(c.id); }}>
                <input type="checkbox" checked={c.visible} onChange={(e) => p.onToggleCalendar(c.id, e.target.checked)} style={{ accentColor: c.color }} />
                <span className="cal-check" style={{ background: c.visible ? c.color : 'transparent', borderColor: c.color }} aria-hidden>
                  {c.visible && <Icon name="check" size={14} />}
                </span>
                <span className="cal-name">{c.name}</span>
                {c.kind === 'job' && <span className="tag" title={c.remote ? 'Remote job: overlapping personal events and errands aren’t flagged' : undefined}>{c.remote ? 'remote' : 'job'}</span>}
              </label>
            </li>
          ))}
        </ul>
        <button type="button" className="link small add-calendar-link" onClick={p.onAddCalendar}>
          <Icon name="plus" size={16} /> Add a job or calendar
        </button>
      </section>

      <section className="side-section">
        <div className="side-heading">
          <h2>{p.weekLabel}</h2>
        </div>
        {jobTotals.length === 0 ? (
          <p className="muted small">No job calendars yet.</p>
        ) : (
          <ul className="totals">
            {jobTotals.map((t) => (
              <li key={t.calendar.id}>
                <span className="dot" style={{ background: t.calendar.color }} />
                <span className="cal-name">{t.calendar.name}</span>
                <span className="num">{formatDuration(t.minutes)}</span>
                {t.earnings !== undefined && (
                  <span className="num muted" title={t.stipend ? `${money.format(t.stipend.perMonth)}/month stipend, spread across the year` : t.byRate && t.byRate.length > 1 ? t.byRate.map((r) => `${r.rate.name}: ${formatDuration(r.minutes)} · ${money.format(r.earnings)}`).join('\n') : undefined}>
                    {t.stipend ? '~' : ''}
                    {money.format(t.earnings)}
                  </span>
                )}
              </li>
            ))}
            <li className="total-row">
              <span className="cal-name">Total work</span>
              <span className="num">{formatDuration(totalMinutes)}</span>
              {totalEarnings > 0 && <span className="num muted">{money.format(totalEarnings)}</span>}
            </li>
          </ul>
        )}
        {p.weekConflicts.length > 0 && (
          <div className="conflict-box">
            <strong>
              <Icon name="warning" size={16} /> {p.weekConflicts.length} overlap{p.weekConflicts.length > 1 ? 's' : ''}
            </strong>
            <ul>
              {p.weekConflicts.slice(0, 4).map((c) => (
                <li key={`${c.a.key}|${c.b.key}`}>
                  <button type="button" className="link" onClick={() => p.onJumpTo(c.b.start)}>
                    {formatDay(c.b.start)} {formatTime(c.b.start)}: {c.a.title} &amp; {c.b.title}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <section className="side-section side-actions">
        <button type="button" className="btn btn-tonal full" onClick={p.onPlan}>
          <Icon name="sparkle" size={18} /> {p.plannedThisWeek ? 'Review week plan' : 'Plan my week'}
        </button>
        <button type="button" className="btn btn-outline full" onClick={p.onExport}>
          <Icon name="download" size={18} /> Send to iPhone Calendar
        </button>
        <button type="button" className="btn btn-text full show-mobile" onClick={p.onSettings}>
          <Icon name="settings" size={18} /> Settings
        </button>
        {p.sync.available && <SyncButton sync={p.sync} onClick={p.onSync} />}
      </section>
    </aside>
  );
}

function SyncButton({ sync, onClick }: { sync: Sync; onClick: () => void }) {
  if (!sync.code) {
    return (
      <button type="button" className="sync-pill" onClick={onClick}>
        <Icon name="cloud" size={16} /> Sync with your other devices
      </button>
    );
  }
  const { icon, text } = syncLabel(sync);
  return (
    <button type="button" className={`sync-pill${sync.status === 'error' ? ' is-error' : ''}`} onClick={onClick} title="Sync settings">
      <Icon name={icon} size={16} /> {sync.status === 'offline' ? 'Offline · will sync later' : text}
    </button>
  );
}
