/**
 * Keeping the installed app up to date.
 *
 * A browser only checks for a new service worker when the page loads. On
 * iPhone, a Home Screen app is usually resumed from memory rather than
 * reloaded, so it could stay on an old version for days. So we also check
 * whenever the app comes back to the foreground (and every 30 minutes while
 * it's open), and apply a downloaded update at a moment that won't interrupt:
 * right away if no dialog is open, otherwise as soon as the app is hidden,
 * or when the user taps "Update now".
 */
import { registerSW } from 'virtual:pwa-register';

/** Version from package.json, injected at build time. */
export const APP_VERSION: string = __APP_VERSION__;

const CHECK_EVERY_MS = 30 * 60 * 1000;

type Listener = (ready: boolean) => void;
let registration: ServiceWorkerRegistration | undefined;
let updateReady = false;
const listeners = new Set<Listener>();

const busy = () => document.querySelector('.modal') !== null;

const updateSW = registerSW({
  immediate: true,
  onNeedRefresh() {
    updateReady = true;
    listeners.forEach((l) => l(true));
    if (document.visibilityState === 'hidden' || !busy()) applyUpdate();
  },
  onRegisteredSW(_url, reg) {
    registration = reg;
    if (!reg) return;
    window.setInterval(() => void checkForUpdate(), CHECK_EVERY_MS);
  },
});

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') void checkForUpdate();
  // Leaving the app is the least disruptive moment to switch versions.
  else if (updateReady) applyUpdate();
});

/** Ask the server for a newer version. Resolves true if one is ready to apply. */
export async function checkForUpdate(): Promise<boolean> {
  const reg = registration;
  if (!reg) return false;
  try {
    await reg.update();
  } catch {
    return updateReady; // Offline or unreachable: try again next time.
  }
  // A new version may still be downloading; give it a few seconds to finish.
  const installing = reg.installing;
  if (installing) {
    await new Promise<void>((resolve) => {
      const done = () => installing.state !== 'installing' && resolve();
      installing.addEventListener('statechange', done);
      window.setTimeout(resolve, 10_000);
    });
  }
  return updateReady || Boolean(reg.waiting);
}

/** Switch to the downloaded version (reloads the page; all data is already saved). */
export function applyUpdate(): void {
  // The plugin only reloads for updates it found itself; ours come from reg.update(),
  // so reload as soon as the new version takes control.
  if (!reloading && 'serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (reloading) return;
      reloading = true;
      window.location.reload();
    });
  }
  void updateSW(true);
}

let reloading = false;

/** Subscribe to "an update is ready"; returns an unsubscribe function. */
export function onUpdateReady(listener: Listener): () => void {
  listeners.add(listener);
  if (updateReady) listener(true);
  return () => listeners.delete(listener);
}

export const updatesSupported = () => 'serviceWorker' in navigator;
