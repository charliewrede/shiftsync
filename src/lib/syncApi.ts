/**
 * HTTP client for the sync server (see `worker/`). The server stores one
 * encrypted blob per sync space with a revision number, and only accepts a
 * write that names the current revision (compare-and-set).
 */

/** Set at build time; empty means this build has no sync server and the feature is hidden. */
const BASE = (import.meta.env.VITE_SYNC_URL ?? '').trim().replace(/\/+$/, '');

export const syncAvailable = BASE !== '';

/** The network is down or the server couldn't be reached. */
export class OfflineError extends Error {}

export type GetResult = { rev: number; unchanged: true } | { rev: number; unchanged?: false; data: string | null };
export type PutResult = { ok: true; rev: number } | { ok: false; rev: number; data: string | null };

async function call(method: string, spaceId: string, query = '', body?: unknown): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(`${BASE}/v1/spaces/${spaceId}${query}`, {
      method,
      cache: 'no-store',
      headers: body === undefined ? undefined : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new OfflineError('Offline');
  }
  if (!res.ok && res.status !== 409) {
    const text = await res.text().catch(() => '');
    throw new Error(`Sync server error ${res.status}${text ? `: ${text.slice(0, 200)}` : ''}`);
  }
  return res;
}

/** Fetch the space. Pass the revision you have to get a tiny `unchanged` reply when nothing changed. */
export async function getSpace(spaceId: string, knownRev?: number): Promise<GetResult> {
  const res = await call('GET', spaceId, knownRev ? `?rev=${knownRev}` : '');
  return (await res.json()) as GetResult;
}

/** Write the space if it is still at `baseRev`; otherwise returns the current copy to merge with. */
export async function putSpace(spaceId: string, baseRev: number, data: string): Promise<PutResult> {
  const res = await call('PUT', spaceId, '', { baseRev, data });
  const json = (await res.json()) as { rev: number; data?: string | null };
  return res.status === 409 ? { ok: false, rev: json.rev, data: json.data ?? null } : { ok: true, rev: json.rev };
}

export async function deleteSpace(spaceId: string): Promise<void> {
  await call('DELETE', spaceId);
}
