import { useEffect, useState } from 'react';
import type { Sync } from '../state/useSync';
import { Icon } from './Modal';

const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** "just now", "3 min ago", or a time. */
export function syncedAgo(iso: string | null, now = Date.now()): string {
  if (!iso) return 'not yet';
  const s = Math.round((now - new Date(iso).getTime()) / 1000);
  if (s < 45) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  return new Date(iso).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' });
}

export function syncLabel(sync: Sync): { icon: string; text: string } {
  switch (sync.status) {
    case 'syncing':
      return { icon: 'cloud', text: 'Syncing…' };
    case 'offline':
      return { icon: 'cloudOff', text: 'Offline · changes will sync when you’re back online' };
    case 'error':
      return { icon: 'cloudOff', text: 'Sync problem' };
    default:
      return { icon: 'cloudDone', text: `Synced ${syncedAgo(sync.lastSyncedAt)}` };
  }
}

/** Typed-code form, shared by Settings and first-run setup. */
export function JoinForm({ onJoin, submitLabel = 'Link this device' }: { onJoin: (code: string) => Promise<void>; submitLabel?: string }) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <form
      className="sync-join"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setErr(null);
        try {
          await onJoin(code);
        } catch (error) {
          setErr(errorText(error));
        } finally {
          setBusy(false);
        }
      }}
    >
      <label className="field">
        <span>Sync code from your other device</span>
        <input
          className="sync-code-input"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder="XXXX-XXXX-XXXX-XXXX-XXXX"
          autoCapitalize="characters"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          inputMode="text"
          maxLength={40}
        />
      </label>
      {err && <p className="sync-error small">{err}</p>}
      <button type="submit" className="btn btn-primary" disabled={busy || code.replace(/[^0-9a-z]/gi, '').length < 20}>
        {busy ? 'Linking…' : submitLabel}
      </button>
    </form>
  );
}

export function SyncSettings({ sync, hasData, notify }: { sync: Sync; hasData: boolean; notify: (message: string, detail?: string) => void }) {
  const [mode, setMode] = useState<'choose' | 'join'>('choose');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [, tick] = useState(0);

  // Keep "Synced 2 min ago" fresh while open.
  useEffect(() => {
    const id = window.setInterval(() => tick((n) => n + 1), 15_000);
    return () => window.clearInterval(id);
  }, []);

  if (!sync.available) {
    return (
      <div className="settings-stack">
        <section>
          <h3>Sync isn’t set up for this copy of ShiftSync</h3>
          <p className="muted small">
            This build has no sync server configured. If you host ShiftSync yourself, deploy the server in <code>worker/</code> and build with <code>VITE_SYNC_URL</code> set to
            its address (see the README).
          </p>
        </section>
      </div>
    );
  }

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setErr(null);
    try {
      await fn();
    } catch (error) {
      setErr(errorText(error));
    } finally {
      setBusy(false);
    }
  };

  if (!sync.code) {
    return (
      <div className="settings-stack">
        <section>
          <h3>Keep your iPhone and computer in sync</h3>
          <p className="muted small">
            Turn on sync on one device to get a private sync code, then enter that code on your other devices. Changes show up everywhere within a few seconds, and
            ShiftSync keeps working offline and catches up later. No account needed.
          </p>
          <p className="muted small">Your schedule is encrypted on your device with the code before it’s uploaded, so the sync server can’t read it.</p>
        </section>
        {mode === 'choose' ? (
          <section className="button-row">
            <button type="button" className="btn btn-primary" disabled={busy} onClick={() => run(async () => void (await sync.start(), notify('Sync is on', 'Enter the code on your other device.')))}>
              <Icon name="cloud" size={18} /> {busy ? 'Turning on…' : 'Turn on sync'}
            </button>
            <button type="button" className="btn btn-outline" disabled={busy} onClick={() => setMode('join')}>
              I have a sync code
            </button>
          </section>
        ) : (
          <section>
            <JoinForm
              onJoin={async (code) => {
                if (hasData && !confirm('Link this device? Events already on this device will be combined with your synced schedule.')) return;
                await sync.join(code);
                notify('Device linked', 'Your schedule is now synced.');
              }}
            />
            <button type="button" className="btn btn-text" onClick={() => setMode('choose')}>
              Back
            </button>
          </section>
        )}
        {err && <p className="sync-error small">{err}</p>}
      </div>
    );
  }

  const label = syncLabel(sync);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(sync.code!);
      notify('Sync code copied');
    } catch {
      notify('Couldn’t copy', 'Select the code and copy it by hand.');
    }
  };

  return (
    <div className="settings-stack">
      <section>
        <h3>Sync is on</h3>
        <p className={`sync-status${sync.status === 'error' ? ' is-error' : ''}`}>
          <Icon name={label.icon} size={18} /> {label.text}
          <button type="button" className="btn btn-text small" onClick={sync.syncNow} disabled={sync.status === 'syncing'}>
            Sync now
          </button>
        </p>
        {sync.error && <p className="sync-error small">{sync.error}</p>}
      </section>
      <section>
        <h3>Your sync code</h3>
        <p className="muted small">On your other device, open ShiftSync → Settings → Sync → “I have a sync code” and enter:</p>
        <div className="sync-code" aria-label="Sync code">
          {sync.code}
        </div>
        <div className="button-row">
          <button type="button" className="btn btn-outline" onClick={copy}>
            <Icon name="copy" size={18} /> Copy
          </button>
          {'share' in navigator && (
            <button type="button" className="btn btn-outline" onClick={() => navigator.share({ text: sync.code! }).catch(() => undefined)}>
              <Icon name="share" size={18} /> Share
            </button>
          )}
        </div>
        <p className="muted small">Anyone with this code can see and change your schedule. Only share it with your own devices.</p>
      </section>
      <section>
        <h3>Turn off sync</h3>
        <div className="button-row">
          <button
            type="button"
            className="btn btn-outline"
            disabled={busy}
            onClick={() => {
              if (confirm('Stop syncing this device? Your schedule stays on this device and on your other devices.')) void run(async () => (await sync.stop(), notify('Sync turned off on this device')));
            }}
          >
            Turn off on this device
          </button>
          <button
            type="button"
            className="btn btn-danger"
            disabled={busy}
            onClick={() => {
              if (confirm('Turn off sync everywhere and delete the synced copy from the server? Every device keeps its own copy of your schedule.'))
                void run(async () => (await sync.stop({ everywhere: true }), notify('Sync turned off', 'The server copy was deleted.')));
            }}
          >
            Turn off everywhere
          </button>
        </div>
        {err && <p className="sync-error small">{err}</p>}
      </section>
    </div>
  );
}
