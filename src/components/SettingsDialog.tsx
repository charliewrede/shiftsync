import { useRef, useState } from 'react';
import type { Store } from '../state/useStore';
import type { Calendar, PayPlan, PayRate } from '../lib/types';
import { newRate, stipendPerMonth, stipendPerWeek } from '../lib/pay';
import { PALETTE, parseBackup, serializeBackup } from '../lib/storage';
import { sampleState } from '../lib/sample';
import { formatDuration, toDateKey, uid } from '../lib/dates';
import { notificationsSupported, requestNotificationPermission, showSystemNotification } from '../lib/notifications';
import { REMINDER_OPTIONS } from './EventEditor';
import { describeOffset } from '../lib/notifications';
import { Icon, Modal } from './Modal';
import type { Sync } from '../state/useSync';
import { SyncSettings } from './SyncSettings';

export type SettingsTab = 'calendars' | 'notifications' | 'chores' | 'sync' | 'data';

interface Props {
  store: Store;
  sync: Sync;
  initialTab?: SettingsTab;
  onClose: () => void;
  notify: (message: string, detail?: string) => void;
}

export function SettingsDialog({ store, sync, initialTab = 'calendars', onClose, notify }: Props) {
  const [tab, setTab] = useState<SettingsTab>(initialTab);
  const tabs: [SettingsTab, string][] = [
    ['calendars', 'Calendars'],
    ['notifications', 'Reminders'],
    ['chores', 'Errands'],
    ['sync', 'Sync'],
    ['data', 'Data'],
  ];
  return (
    <Modal title="Settings" size="lg" onClose={onClose}>
      <div className="tabs" role="tablist">
        {tabs.map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} className={tab === id ? 'active' : ''} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </div>
      <div role="tabpanel">
        {tab === 'calendars' && <CalendarsTab store={store} />}
        {tab === 'notifications' && <RemindersTab store={store} notify={notify} />}
        {tab === 'chores' && <ChoresTab store={store} />}
        {tab === 'sync' && <SyncSettings sync={sync} hasData={store.state.events.length > 0} notify={notify} />}
        {tab === 'data' && <DataTab store={store} synced={!!sync.code} notify={notify} onClose={onClose} />}
      </div>
    </Modal>
  );
}

function CalendarsTab({ store }: { store: Store }) {
  const { calendars, events } = store.state;
  return (
    <div>
      <p className="muted">Rename your jobs, pick colors, mark remote jobs, and set how each job pays to see weekly pay estimates.</p>
      <ul className="calendar-editor">
        {calendars.map((c) => {
          const count = events.filter((e) => e.calendarId === c.id).length;
          return (
            <li key={c.id}>
              <div className="calendar-row">
              <input type="color" value={c.color} onChange={(e) => store.updateCalendar(c.id, { color: e.target.value })} aria-label={`${c.name} color`} className="color-input" />
              <input className="grow" value={c.name} onChange={(e) => store.updateCalendar(c.id, { name: e.target.value })} aria-label="Calendar name" maxLength={60} />
              <select value={c.kind} onChange={(e) => store.updateCalendar(c.id, { kind: e.target.value as 'job' | 'personal' })} aria-label="Type">
                <option value="job">Job</option>
                <option value="personal">Personal</option>
              </select>
              <button
                type="button"
                className="icon-btn small"
                aria-label={`Delete ${c.name}`}
                disabled={calendars.length <= 1}
                onClick={() => {
                  if (confirm(`Delete “${c.name}”${count ? ` and its ${count} event${count > 1 ? 's' : ''}` : ''}?`)) store.deleteCalendar(c.id);
                }}
              >
                <Icon name="trash" size={18} />
              </button>
              </div>
              {c.kind === 'job' && (
                <label className="field inline job-location">
                  <span>Work location</span>
                  <select value={c.remote ? 'remote' : 'in-person'} aria-label={`Where you work ${c.name}`} onChange={(e) => store.updateCalendar(c.id, { remote: e.target.value === 'remote' ? true : undefined })}>
                    <option value="in-person">In person</option>
                    <option value="remote">Remote</option>
                  </select>
                  <span className="muted small">{c.remote ? 'Can overlap personal events and errands; overlapping another job is still flagged.' : 'Any overlap is flagged.'}</span>
                </label>
              )}
              {c.kind === 'job' && <PayEditor calendar={c} onChange={(pay) => store.updateCalendar(c.id, { pay })} />}
            </li>
          );
        })}
      </ul>
      <button
        type="button"
        className="btn btn-outline"
        onClick={() => store.addCalendar({ name: `Job ${calendars.filter((c) => c.kind === 'job').length + 1}`, color: PALETTE[calendars.length % PALETTE.length]!, kind: 'job', visible: true })}
      >
        <Icon name="plus" size={18} /> Add calendar
      </button>
    </div>
  );
}

type PayKind = 'none' | 'rates' | 'stipend';

/** How one job pays: shift-type rates (hourly or per shift) or a fixed stipend. */
function PayEditor({ calendar, onChange }: { calendar: Calendar; onChange: (pay: PayPlan | undefined) => void }) {
  const pay = calendar.pay;
  const kind: PayKind = pay?.type ?? 'none';
  const amountInput = (value: number, set: (n: number) => void, label: string) => (
    <label className="rate">
      $
      <input type="number" min={0} step={0.25} inputMode="decimal" value={value || ''} placeholder="0" onChange={(e) => set(Math.max(0, Number(e.target.value) || 0))} aria-label={label} />
    </label>
  );
  const setRates = (rates: PayRate[]) => onChange({ type: 'rates', rates });

  return (
    <div className="pay-editor">
      <label className="field inline">
        <span>Pay</span>
        <select
          value={kind}
          aria-label={`How ${calendar.name} pays`}
          onChange={(e) => {
            const k = e.target.value as PayKind;
            if (k === 'none') onChange(undefined);
            else if (k === 'rates') onChange({ type: 'rates', rates: [newRate()] });
            else onChange({ type: 'stipend', amount: 0, period: 'month' });
          }}
        >
          <option value="none">Not tracked</option>
          <option value="rates">By the hour / shift</option>
          <option value="stipend">Fixed stipend</option>
        </select>
      </label>

      {pay?.type === 'rates' && (
        <>
          <ul className="rate-list">
            {pay.rates.map((r, i) => {
              const update = (patch: Partial<PayRate>) => setRates(pay.rates.map((x) => (x.id === r.id ? { ...x, ...patch } : x)));
              return (
                <li key={r.id}>
                  <input className="grow" value={r.name} onChange={(e) => update({ name: e.target.value })} aria-label="Shift type name" placeholder="Shift type, e.g. Lead" maxLength={40} />
                  {amountInput(r.amount, (amount) => update({ amount }), `${r.name || 'Rate'} amount`)}
                  <select value={r.per} onChange={(e) => update({ per: e.target.value as PayRate['per'] })} aria-label={`${r.name || 'Rate'} unit`}>
                    <option value="hour">per hour</option>
                    <option value="shift">per shift</option>
                  </select>
                  {i === 0 && pay.rates.length > 1 ? <span className="tag" title="New shifts use this rate unless you pick another">default</span> : <span className="tag-spacer" />}
                  <button type="button" className="icon-btn small" aria-label={`Remove ${r.name || 'rate'}`} disabled={pay.rates.length <= 1} onClick={() => setRates(pay.rates.filter((x) => x.id !== r.id))}>
                    <Icon name="close" size={16} />
                  </button>
                </li>
              );
            })}
          </ul>
          <button type="button" className="btn btn-text small" onClick={() => setRates([...pay.rates, newRate('', 0)])}>
            <Icon name="plus" size={16} /> Add a pay rate
          </button>
          {pay.rates.length > 1 && <p className="hint">Pick the rate for each shift in the event editor. Shifts without one use the first rate.</p>}
        </>
      )}

      {pay?.type === 'stipend' && (
        <div className="rate-list">
          <div className="stipend-row">
            {amountInput(pay.amount, (amount) => onChange({ ...pay, amount }), `${calendar.name} stipend amount`)}
            <select value={pay.period} onChange={(e) => onChange({ ...pay, period: e.target.value as 'month' | 'week' })} aria-label="Stipend period">
              <option value="month">per month</option>
              <option value="week">per week</option>
            </select>
          </div>
          {pay.amount > 0 && (
            <p className="hint">
              Counted as about {usd(stipendPerWeek(pay))} a week ({usd(stipendPerMonth(pay))} a month), no matter how many hours you work. The weekly review also shows what that works out to per hour.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

const usd = (n: number) => new Intl.NumberFormat(undefined, { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(n);

function RemindersTab({ store, notify }: { store: Store; notify: Props['notify'] }) {
  const s = store.state.settings;
  const [permission, setPermission] = useState(() => (notificationsSupported() ? Notification.permission : 'unsupported'));
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches;
  const isIos = /iPad|iPhone|iPod/.test(navigator.userAgent);

  const toggle = async (on: boolean) => {
    if (!on) return store.updateSettings({ notificationsEnabled: false });
    const result = await requestNotificationPermission();
    setPermission(result);
    store.updateSettings({ notificationsEnabled: result === 'granted' });
    if (result === 'denied') notify('Notifications are blocked', 'Allow them in your browser or system settings.');
  };

  return (
    <div className="settings-stack">
      <section>
        <h3>Reminders while ShiftSync is open</h3>
        <label className="checkbox">
          <input type="checkbox" checked={s.notificationsEnabled && permission === 'granted'} disabled={permission === 'unsupported'} onChange={(e) => void toggle(e.target.checked)} />
          Show system notifications for reminders
        </label>
        <p className="muted small">
          {permission === 'unsupported'
            ? isIos && !isStandalone
              ? 'On iPhone, add ShiftSync to your Home Screen first (Share → Add to Home Screen), then turn this on from the installed app.'
              : 'This browser does not support notifications. You will still see in-app reminders.'
            : permission === 'denied'
              ? 'Notifications are blocked for this site. Allow them in browser/system settings.'
              : 'Web apps can only notify you while they are open. For reminders any time, use “Send to iPhone Calendar”, which puts alarms in Apple Calendar.'}
        </p>
        {s.notificationsEnabled && permission === 'granted' && (
          <button type="button" className="btn btn-outline small" onClick={() => void showSystemNotification('ShiftSync test', 'Notifications are working.', 'test')}>
            Send test notification
          </button>
        )}
        <label className="field inline">
          <span>Default reminder for new events</span>
          <select value={s.defaultReminderMinutes ?? 'none'} onChange={(e) => store.updateSettings({ defaultReminderMinutes: e.target.value === 'none' ? null : Number(e.target.value) })}>
            {REMINDER_OPTIONS.map((m) => (
              <option key={m ?? 'none'} value={m ?? 'none'}>
                {m === null ? 'No reminder' : m === 0 ? 'At start time' : `${describeOffset(m)} before`}
              </option>
            ))}
          </select>
        </label>
      </section>
      <section>
        <h3>Sunday planning prompt</h3>
        <label className="checkbox">
          <input type="checkbox" checked={s.sundayPrompt.enabled} onChange={(e) => store.updateSettings({ sundayPrompt: { ...s.sundayPrompt, enabled: e.target.checked } })} />
          Remind me every Sunday to plan the week ahead
        </label>
        <label className="field inline">
          <span>At</span>
          <input type="time" value={s.sundayPrompt.time} onChange={(e) => e.target.value && store.updateSettings({ sundayPrompt: { ...s.sundayPrompt, time: e.target.value } })} />
        </label>
        <p className="muted small">ShiftSync shows a banner on Sundays. Include the Sunday reminder in a calendar export to get a phone alert too.</p>
      </section>
      <section>
        <h3>Calendar</h3>
        <label className="field inline">
          <span>Week starts on</span>
          <select value={s.weekStartsOn} onChange={(e) => store.updateSettings({ weekStartsOn: Number(e.target.value) as 0 | 1 })}>
            <option value={0}>Sunday</option>
            <option value={1}>Monday</option>
          </select>
        </label>
      </section>
    </div>
  );
}

function ChoresTab({ store }: { store: Store }) {
  const s = store.state.settings;
  const setTemplates = (choreTemplates: typeof s.choreTemplates) => store.updateSettings({ choreTemplates });
  return (
    <div className="settings-stack">
      <section>
        <h3>When errands can be scheduled</h3>
        <div className="field-row">
          <label className="field inline">
            <span>From</span>
            <input type="time" value={s.choreWindow.start} onChange={(e) => e.target.value && store.updateSettings({ choreWindow: { ...s.choreWindow, start: e.target.value } })} />
          </label>
          <label className="field inline">
            <span>to</span>
            <input type="time" value={s.choreWindow.end} onChange={(e) => e.target.value && store.updateSettings({ choreWindow: { ...s.choreWindow, end: e.target.value } })} />
          </label>
          <label className="field inline">
            <span>Buffer around shifts</span>
            <select value={s.choreBufferMinutes} onChange={(e) => store.updateSettings({ choreBufferMinutes: Number(e.target.value) })}>
              {[0, 15, 30, 45, 60].map((m) => (
                <option key={m} value={m}>
                  {m ? formatDuration(m) : 'None'}
                </option>
              ))}
            </select>
          </label>
        </div>
      </section>
      <section>
        <h3>Errand list</h3>
        <ul className="calendar-editor">
          {s.choreTemplates.map((c) => (
            <li key={c.id}>
              <input className="grow" value={c.title} aria-label="Errand name" onChange={(e) => setTemplates(s.choreTemplates.map((x) => (x.id === c.id ? { ...x, title: e.target.value } : x)))} />
              <select value={c.durationMinutes} aria-label="Duration" onChange={(e) => setTemplates(s.choreTemplates.map((x) => (x.id === c.id ? { ...x, durationMinutes: Number(e.target.value) } : x)))}>
                {[15, 30, 45, 60, 90, 120, 180, 240].map((m) => (
                  <option key={m} value={m}>
                    {formatDuration(m)}
                  </option>
                ))}
              </select>
              <button type="button" className="icon-btn small" aria-label={`Remove ${c.title}`} onClick={() => setTemplates(s.choreTemplates.filter((x) => x.id !== c.id))}>
                <Icon name="trash" size={18} />
              </button>
            </li>
          ))}
        </ul>
        <button type="button" className="btn btn-outline" onClick={() => setTemplates([...s.choreTemplates, { id: uid(), title: 'New errand', durationMinutes: 30 }])}>
          <Icon name="plus" size={18} /> Add errand
        </button>
      </section>
    </div>
  );
}

function DataTab({ store, synced, notify, onClose }: { store: Store; synced: boolean; notify: Props['notify']; onClose: () => void }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const download = () => {
    const blob = new Blob([serializeBackup(store.state)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `shiftsync-backup-${toDateKey(new Date())}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };
  const restore = async (file: File) => {
    try {
      const next = parseBackup(await file.text());
      if (!confirm(`Replace everything on this device with the backup (${next.events.length} events)?`)) return;
      store.replaceState(next);
      notify('Backup restored', `${next.events.length} events loaded`);
      onClose();
    } catch (err) {
      notify('Could not restore backup', err instanceof Error ? err.message : String(err));
    }
  };
  return (
    <div className="settings-stack">
      <section>
        <h3>Backups</h3>
        <p className="muted small">
          {synced
            ? 'Sync is on, so your devices share one schedule (encrypted on the sync server). A backup file is still a good idea before big changes.'
            : 'Your schedule is saved on this device. To use it on your iPhone and computer, turn on Sync. You can also download a backup file and restore it elsewhere.'}
        </p>
        <div className="button-row">
          <button type="button" className="btn btn-outline" onClick={download}>
            <Icon name="download" size={18} /> Download backup
          </button>
          <button type="button" className="btn btn-outline" onClick={() => fileRef.current?.click()}>
            Restore from backup…
          </button>
          <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => e.target.files?.[0] && void restore(e.target.files[0])} />
        </div>
      </section>
      <section>
        <h3>Demo</h3>
        <p className="muted small">Load a sample week with three jobs to see how ShiftSync works. This replaces your current data (you can undo).</p>
        <button
          type="button"
          className="btn btn-outline"
          onClick={() => {
            if (store.state.events.length && !confirm('Replace your current data with sample data?')) return;
            store.replaceState(sampleState());
            notify('Sample week loaded', 'Use Undo to go back.');
            onClose();
          }}
        >
          Load sample data
        </button>
      </section>
      <section>
        <h3>Reset</h3>
        <button
          type="button"
          className="btn btn-danger"
          onClick={() => {
            if (!confirm(synced ? 'Delete all calendars, events and settings on this device and unlink it from sync? Your other devices keep their copy.' : 'Delete all calendars, events and settings on this device? Download a backup first if you want to keep them.')) return;
            // Only remove ShiftSync's keys: GitHub Pages sites of one user share an origin.
            Object.keys(localStorage)
              .filter((k) => k.startsWith('shiftsync:'))
              .forEach((k) => localStorage.removeItem(k));
            location.reload();
          }}
        >
          Erase everything
        </button>
      </section>
    </div>
  );
}
