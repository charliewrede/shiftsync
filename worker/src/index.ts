/**
 * ShiftSync sync server.
 *
 * Stores one opaque, client-encrypted blob per "sync space", plus a revision
 * number. The server can't read the data: the app encrypts it with a key
 * derived from the sync code, which never leaves the user's devices. The
 * space id in the URL is a separate hash of the code.
 *
 *   GET    /v1/spaces/:id[?rev=N]  -> { rev, data } (data null if empty), or { rev, unchanged: true }
 *   PUT    /v1/spaces/:id {baseRev, data} -> 200 { rev } | 409 { rev, data } if baseRev is stale
 *   DELETE /v1/spaces/:id          -> 204
 *
 * Each space is its own Durable Object, so writes to a space are serialized
 * and the compare-and-set on `baseRev` is race-free. Spaces untouched for a
 * year are deleted automatically.
 */
import { DurableObject } from 'cloudflare:workers';

interface Env {
  SPACES: DurableObjectNamespace<SyncSpace>;
  ALLOWED_ORIGINS?: string;
}

/** Max encrypted payload (Durable Object values are limited to 2 MB). */
const MAX_DATA = 1_800_000;
const EXPIRE_MS = 365 * 24 * 60 * 60 * 1000;

type Snapshot = { rev: number; data: string | null };

export class SyncSpace extends DurableObject<Env> {
  async read(): Promise<Snapshot> {
    const rev = (await this.ctx.storage.get<number>('rev')) ?? 0;
    const data = (await this.ctx.storage.get<string>('data')) ?? null;
    return { rev, data };
  }

  async write(baseRev: number, data: string): Promise<{ ok: true; rev: number } | ({ ok: false } & Snapshot)> {
    const current = await this.read();
    if (current.rev !== baseRev) return { ok: false, ...current };
    const rev = current.rev + 1;
    await this.ctx.storage.put({ rev, data });
    await this.ctx.storage.setAlarm(Date.now() + EXPIRE_MS);
    return { ok: true, rev };
  }

  async erase(): Promise<void> {
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }

  async alarm(): Promise<void> {
    await this.ctx.storage.deleteAll();
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const origin = request.headers.get('origin');
    const allowed = (env.ALLOWED_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
    const cors: Record<string, string> = {
      'access-control-allow-methods': 'GET, PUT, DELETE, OPTIONS',
      'access-control-allow-headers': 'content-type',
      'access-control-max-age': '86400',
      vary: 'origin',
    };
    if (origin && allowed.includes(origin)) cors['access-control-allow-origin'] = origin;

    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), { status, headers: { ...cors, 'content-type': 'application/json', 'cache-control': 'no-store' } });
    const text = (body: string, status: number) => new Response(body, { status, headers: { ...cors, 'cache-control': 'no-store' } });

    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });

    const url = new URL(request.url);
    if (url.pathname === '/' || url.pathname === '/health') return text('ShiftSync sync server is running.', 200);

    const match = /^\/v1\/spaces\/([a-f0-9]{64})$/.exec(url.pathname);
    if (!match) return text('Not found', 404);
    const space = env.SPACES.get(env.SPACES.idFromName(match[1]!));

    if (request.method === 'GET') {
      const snap = await space.read();
      const known = Number(url.searchParams.get('rev'));
      if (snap.rev > 0 && known === snap.rev) return json({ rev: snap.rev, unchanged: true });
      return json(snap);
    }

    if (request.method === 'PUT') {
      if (Number(request.headers.get('content-length') ?? 0) > MAX_DATA + 1000) return text('Too large', 413);
      let body: { baseRev?: unknown; data?: unknown };
      try {
        body = await request.json();
      } catch {
        return text('Invalid JSON', 400);
      }
      const { baseRev, data } = body;
      if (typeof baseRev !== 'number' || !Number.isInteger(baseRev) || baseRev < 0) return text('Invalid baseRev', 400);
      if (typeof data !== 'string' || !data || data.length > MAX_DATA || !/^[A-Za-z0-9+/=]+$/.test(data)) return text('Invalid data', 400);
      const res = await space.write(baseRev, data);
      return res.ok ? json({ rev: res.rev }) : json({ rev: res.rev, data: res.data }, 409);
    }

    if (request.method === 'DELETE') {
      await space.erase();
      return new Response(null, { status: 204, headers: cors });
    }

    return text('Method not allowed', 405);
  },
} satisfies ExportedHandler<Env>;
