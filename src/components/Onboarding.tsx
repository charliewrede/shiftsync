import { useState } from 'react';
import type { Store } from '../state/useStore';
import { sampleState } from '../lib/sample';
import { hourlyPlan } from '../lib/pay';
import { defaultCheckIns } from '../lib/checkins';
import { Modal } from './Modal';
import type { Sync } from '../state/useSync';
import { JoinForm } from './SyncSettings';

/** First-run setup: name the three jobs, pick the Sunday reminder time. */
export function Onboarding({ store, sync, onDone }: { store: Store; sync: Sync; onDone: (opts: { sample: boolean; linked?: boolean }) => void }) {
  const jobs = store.state.calendars.filter((c) => c.kind === 'job');
  const [names, setNames] = useState(() => jobs.map(() => ''));
  const [rates, setRates] = useState(() => jobs.map(() => ''));
  const [sundayTime, setSundayTime] = useState(store.state.settings.checkIns.find((c) => c.kind === 'plan')?.time ?? '18:00');
  const [linking, setLinking] = useState(false);

  const start = () => {
    jobs.forEach((job, i) => {
      const rate = Number(rates[i]);
      store.updateCalendar(job.id, { name: names[i]!.trim() || job.name, pay: rate > 0 ? hourlyPlan(rate) : undefined });
    });
    store.updateSettings({ checkIns: defaultCheckIns(sundayTime) });
    onDone({ sample: false });
  };

  const sample = () => {
    store.replaceState(sampleState());
    onDone({ sample: true });
  };

  if (linking) {
    return (
      <Modal
        title="Link to your other device"
        onClose={() => setLinking(false)}
        footer={
          <button type="button" className="btn btn-text" onClick={() => setLinking(false)}>
            Back
          </button>
        }
      >
        <p>On the device where you already use ShiftSync, open <b>Settings → Sync</b>. Turn on sync there if it’s off, then type the sync code here.</p>
        <JoinForm
          submitLabel="Link and load my schedule"
          onJoin={async (code) => {
            await sync.join(code, { replaceLocal: true });
            onDone({ sample: false, linked: true });
          }}
        />
      </Modal>
    );
  }

  return (
    <Modal
      title="Welcome to ShiftSync"
      onClose={start}
      footer={
        <>
          <button type="button" className="btn btn-text" onClick={sample}>
            Explore with sample data
          </button>
          <span className="spacer" />
          <button type="button" className="btn btn-primary" onClick={start}>
            Get started
          </button>
        </>
      }
    >
      <p>All your jobs, errands and life in one calendar. Every Sunday, ShiftSync helps you plan the week ahead, then sends it to your phone's calendar for reminders.</p>
      <h3>What are your jobs?</h3>
      <div className="onboard-jobs">
        {jobs.map((job, i) => (
          <div className="onboard-job" key={job.id}>
            <span className="dot big" style={{ background: job.color }} />
            <input
              placeholder={`${job.name} (e.g. ${['Campus Café', 'Bike Shop', 'Tutoring'][i] ?? 'Job'})`}
              aria-label={`Name of job ${i + 1}`}
              value={names[i]}
              data-autofocus={i === 0 ? true : undefined}
              onChange={(e) => setNames(names.map((n, j) => (j === i ? e.target.value : n)))}
              maxLength={60}
            />
            <label className="rate">
              $
              <input type="number" min={0} step={0.25} placeholder="rate" aria-label={`Hourly rate for job ${i + 1} (optional)`} value={rates[i]} onChange={(e) => setRates(rates.map((r, j) => (j === i ? e.target.value : r)))} />
              /hr
            </label>
          </div>
        ))}
      </div>
      <p className="muted small">Pay is optional and only used to estimate weekly earnings. In <b>Settings → Calendars</b> you can add more pay types per job (like a higher rate for certain shifts, or a flat amount per shift) or switch a job to a monthly stipend.</p>
      <label className="field inline">
        <span>Remind me to plan my week on Sundays at</span>
        <input type="time" value={sundayTime} onChange={(e) => e.target.value && setSundayTime(e.target.value)} />
      </label>
      {sync.available && (
        <p className="onboard-link">
          Already use ShiftSync on another device?{' '}
          <button type="button" className="link" onClick={() => setLinking(true)}>
            Link it with a sync code
          </button>
        </p>
      )}
    </Modal>
  );
}
