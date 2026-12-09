/// <reference types="vite/client" />

/** package.json version, injected by vite.config.ts. */
declare const __APP_VERSION__: string;

interface ImportMetaEnv {
  /** Base URL of the sync server (the Cloudflare Worker in `worker/`). Unset = sync is hidden. */
  readonly VITE_SYNC_URL?: string;
}
