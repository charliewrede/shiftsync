/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Base URL of the sync server (the Cloudflare Worker in `worker/`). Unset = sync is hidden. */
  readonly VITE_SYNC_URL?: string;
}
