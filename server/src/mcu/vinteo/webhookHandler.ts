// Receives Vinteo webhook calls and turns them into console events.
import { EventEmitter } from 'node:events';
import { timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';

export function createVinteoWebhookHandler({
  authToken,
  allowUnauthenticated = false,
  serverId = 'vinteo',
  dedupeSize = 2000,
  maxBodyBytes = 1 << 20,
}: {
  authToken?: string;
  allowUnauthenticated?: boolean;
  serverId?: string;
  dedupeSize?: number;
  maxBodyBytes?: number;
} = {}) {
  const events = new EventEmitter();
  const seen = new Set<string>();

  const handler = async (req: IncomingMessage & { body?: any }, res: ServerResponse) => {
    if ((req.method || 'POST') !== 'POST') return send(res, 405, { status: 'error', message: 'POST only' });
    if (!authToken) {
      if (!allowUnauthenticated) return send(res, 401, { status: 'error', message: 'webhook token not configured' });
    } else if (!checkAuth(req.headers, authToken)) {
      return send(res, 401, { status: 'error', message: 'unauthorized' });
    }

    let body = req.body;
    if (body === undefined || Buffer.isBuffer(body)) {
      try {
        const text = Buffer.isBuffer(body) ? body.toString('utf8') : await readBody(req, maxBodyBytes);
        body = text ? JSON.parse(text) : null;
      } catch (e: any) {
        const status = e?.code === 'BODY_TOO_LARGE' ? 413 : 400;
        return send(res, status, { status: 'error', message: `invalid body: ${e.message}` });
      }
    }

    let accepted = 0;
    for (const raw of Array.isArray(body) ? body : [body]) {
      if (!raw || typeof raw !== 'object' || typeof raw.type !== 'string') {
        if (events.listenerCount('error')) events.emit('error', new Error('Malformed Vinteo webhook event'));
        continue;
      }
      const key = raw.id != null ? String(raw.id) : null;
      if (key) {
        if (seen.has(key)) continue;
        seen.add(key);
        if (seen.size > dedupeSize) {
          const first = seen.values().next().value;
          if (first) seen.delete(first);
        }
      }
      const evt = normalizeEvent(raw, serverId);
      try {
        events.emit('event', evt);
        events.emit(evt.type, evt);
      } catch (e) {
        if (events.listenerCount('error')) events.emit('error', e);
      }
      accepted += 1;
    }
    send(res, 200, { status: 'success', data: { accepted } });
  };

  return { handler, events };
}

export function normalizeEvent(raw: any, serverId = 'vinteo') {
  const p = raw.payload ?? {};
  const conf = p.conference ?? null;
  const part = p.participant ?? null;
  const confId = conf == null ? null : String(typeof conf === 'object' ? (conf.number ?? conf.id ?? '') : conf);
  const partId = part == null ? null : String(typeof part === 'object' ? (part.number ?? part.id ?? '') : part);
  return {
    vendor: 'vinteo',
    serverId,
    id: raw.id != null ? String(raw.id) : null,
    type: raw.type,
    at: toDate(raw.timestamp),
    conferenceId: confId || null,
    participantId: partId || null,
    payload: p,
  };
}

function toDate(ts: any): Date {
  if (ts == null) return new Date();
  if (typeof ts === 'number') return new Date(ts < 1e12 ? ts * 1000 : ts);
  const d = new Date(ts);
  return Number.isNaN(d.getTime()) ? new Date() : d;
}

function checkAuth(headers: Record<string, any> = {}, expected: string): boolean {
  const h = headers.authorization || headers['x-api-key'] || '';
  const got = String(h).replace(/^Bearer\s+/i, '').trim();
  const a = Buffer.from(got);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

function readBody(req: IncomingMessage, limit: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (c) => {
      const buf = Buffer.isBuffer(c) ? c : Buffer.from(c);
      size += buf.length;
      if (size > limit) {
        const err: any = new Error('body too large');
        err.code = 'BODY_TOO_LARGE';
        reject(err);
        req.destroy();
        return;
      }
      chunks.push(buf);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function send(res: any, status: number, obj: unknown): void {
  if (typeof res.status === 'function' && typeof res.json === 'function') return res.status(status).json(obj);
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(obj));
}
