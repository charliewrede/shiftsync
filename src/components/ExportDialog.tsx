import { useState } from 'react';
import type { AppState } from '../lib/types';
import { CHECK_IN_KINDS, describeCheckIn } from '../lib/checkins';
import { buildIcs, downloadIcs } from '../lib/ics';
import { toDateKey } from '../lib/dates';
import { Icon, Modal } from './Modal';

interface Props {
  state: AppState;
  onExported: (at: string) => void;
  onClose: () => void;
  notify: (message: string, detail?: string) => void;
}

/** Export to Apple / Google / Outlook calendar via an .ics file with alarms. */
export function ExportDialog({ state, onExported, onClose, notify }: Props) {
  const last = state.settings.lastExportAt;
  const [mode, setMode] = useState<'all' | 'changed'>(last ? 'changed' : 'all');
  const [includeCheckIns, setIncludeCheckIns] = useState(!last);
  const activeCheckIns = state.settings.checkIns.filter((c) => c.enabled && c.days.length);
  const [calendarIds, setCalendarIds] = useState(() => new Set(state.calendars.map((c) => c.id)));

  const options = {
    changedSince: mode === 'changed' ? last : undefined,
    calendarIds: [...calendarIds],
    includeCheckIns: includeCheckIns && activeCheckIns.length > 0,
    appUrl: window.location.origin + import.meta.env.BASE_URL,
  };
  const preview = buildIcs(state, options);
  const nothing = preview.eventCount === 0 && !options.includeCheckIns;
  const canShare = typeof navigator !== 'undefined' && 'canShare' in navigator;

  const makeFile = () => {
    const { ics } = buildIcs(state, options);
    return { ics, name: `shiftsync-${toDateKey(new Date())}.ics` };
  };

  const finish = (count: number) => {
    onExported(new Date().toISOString());
    notify('Calendar file ready', `${count} event${count === 1 ? '' : 's'} exported`);
    onClose();
  };

  const download = () => {
    const { ics, name } = makeFile();
    downloadIcs(ics, name);
    finish(preview.eventCount);
  };

  const share = async () => {
    const { ics, name } = makeFile();
    const file = new File([ics], name, { type: 'text/calendar' });
    if (!navigator.canShare?.({ files: [file] })) return download();
    try {
      await navigator.share({ files: [file], title: 'ShiftSync schedule' });
      finish(preview.eventCount);
    } catch {
      /* user cancelled the share sheet */
    }
  };

  return (
    <Modal
      title="Send to iPhone Calendar"
      onClose={onClose}
      footer={
        <>
          <span className="muted small">
            {preview.eventCount} event{preview.eventCount === 1 ? '' : 's'}
            {options.includeCheckIns ? ` + ${activeCheckIns.length} check-in${activeCheckIns.length === 1 ? '' : 's'}` : ''}
          </span>
          <span className="spacer" />
          {canShare && (
            <button type="button" className="btn btn-outline" onClick={share} disabled={nothing}>
              <Icon name="share" size={18} /> Share…
            </button>
          )}
          <button type="button" className="btn btn-primary" onClick={download} disabled={nothing}>
            <Icon name="download" size={18} /> Download .ics
          </button>
        </>
      }
    >
      <p className="muted">
        This creates a calendar file with all your shifts and errands, including their reminders. Once it's added to Apple Calendar, your iPhone alerts you even when
        ShiftSync is closed.
      </p>

      <fieldset className="radio-list">
        <legend>What to export</legend>
        <label>
          <input type="radio" name="mode" checked={mode === 'all'} onChange={() => setMode('all')} />
          Everything
        </label>
        <label className={!last ? 'disabled' : undefined}>
          <input type="radio" name="mode" checked={mode === 'changed'} disabled={!last} onChange={() => setMode('changed')} />
          Only new and changed events{last ? ` since ${new Date(last).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}` : ' (after your first export)'}
        </label>
      </fieldset>

      <fieldset className="check-grid">
        <legend>Calendars</legend>
        {state.calendars.map((c) => (
          <label key={c.id} className="checkbox">
            <input
              type="checkbox"
              checked={calendarIds.has(c.id)}
              style={{ accentColor: c.color }}
              onChange={(e) => {
                const next = new Set(calendarIds);
                if (e.target.checked) next.add(c.id);
                else next.delete(c.id);
                setCalendarIds(next);
              }}
            />
            {c.name}
          </label>
        ))}
      </fieldset>

      <label className="checkbox">
        <input type="checkbox" checked={includeCheckIns && activeCheckIns.length > 0} disabled={!activeCheckIns.length} onChange={(e) => setIncludeCheckIns(e.target.checked)} />
        <span>
          {activeCheckIns.length
            ? <>Include your check-ins as repeating alarms: {activeCheckIns.map((c) => `${CHECK_IN_KINDS.find((k) => k.kind === c.kind)?.label} (${describeCheckIn(c)})`).join('; ')}. You only need this once, or again after you change them.</>
            : 'No check-ins are turned on (Settings → Reminders).'}
        </span>
      </label>

      <details className="howto" open={!last}>
        <summary>How to add it on your iPhone</summary>
        <ol>
          <li>
            Tap <b>Download .ics</b> (or <b>Share…</b> → <b>Calendar</b>). Use Safari: if nothing happens in the home-screen app, open ShiftSync in Safari and export there.
          </li>
          <li>
            iOS shows the events. Tap <b>Add All</b> and pick a calendar. We recommend making a dedicated <b>“ShiftSync”</b> calendar first (Calendar app → Calendars →
            Add Calendar).
          </li>
          <li>Done. Your alerts now come from the iPhone Calendar app. Check Settings → Notifications → Calendar is allowed.</li>
        </ol>
        <p className="muted small">
          <b>Updating later:</b> after changes, export <i>Only new and changed events</i>. Calendar files can't remove events from your phone, so if you edited or deleted
          something, delete the old copy in Apple Calendar. For a clean refresh, delete the “ShiftSync” calendar on your phone and import <i>Everything</i> again.
        </p>
      </details>
    </Modal>
  );
}
