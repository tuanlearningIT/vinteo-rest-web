// HTTP ApiRouter: method + path patterns with :params, declarative RBAC perm guards, JSON bodies, uniform errors.
import type { ServerResponse } from 'node:http';
import { HttpError } from '../domain/errors.ts';
import type { AuthedRequest, Permission, RouteContext } from '../types/server.ts';

export { HttpError };

export type RouteHandler = (ctx: RouteContext) => Promise<unknown> | unknown;

export interface RouteOptions {
  /** Declarative RBAC requirement: Permission string, 'login' (authenticated), or null/undefined (no extra check). */
  perm?: Permission | 'login' | null;
  /** Optional custom JSON body size limit in bytes (defaults to 1MB). */
  maxBodyBytes?: number;
}

interface RouteEntry {
  method: string;
  re: RegExp;
  keys: string[];
  perm?: Permission | 'login' | null;
  maxBodyBytes?: number;
  handler: RouteHandler;
}

export interface RouterAuthGuard {
  requirePerm: (req: AuthedRequest, perm?: string) => unknown;
}

type RegisterFn = {
  (pattern: string, handler: RouteHandler): void;
  (pattern: string, options: RouteOptions, handler: RouteHandler): void;
};

export function createRouter(authGuard?: RouterAuthGuard) {
  const routes: RouteEntry[] = [];

  const add = (method: string, pattern: string, optOrHandler: RouteOptions | RouteHandler, maybeHandler?: RouteHandler) => {
    const options: RouteOptions = typeof optOrHandler === 'function' ? {} : optOrHandler;
    const handler: RouteHandler = typeof optOrHandler === 'function' ? optOrHandler : maybeHandler!;
    const keys: string[] = [];
    const re = new RegExp(
      '^' +
        pattern.replace(/\/:(\w+)/g, (_, k) => {
          keys.push(k);
          return '/([^/]+)';
        }) +
        '/?$'
    );
    routes.push({ method, re, keys, perm: options.perm, maxBodyBytes: options.maxBodyBytes, handler });
  };

  const make = (method: string): RegisterFn =>
    ((pattern: string, a: RouteOptions | RouteHandler, b?: RouteHandler) => add(method, pattern, a, b)) as RegisterFn;

  return {
    get: make('GET'),
    post: make('POST'),
    put: make('PUT'),
    patch: make('PATCH'),
    delete: make('DELETE'),
    async handle(req: AuthedRequest, res: ServerResponse): Promise<boolean> {
      const url = new URL(req.url || '/', 'http://local');
      for (const r of routes) {
        if (r.method !== req.method) continue;
        const m = url.pathname.match(r.re);
        if (!m) continue;
        try {
          const params: Record<string, string> = {};
          for (let i = 0; i < r.keys.length; i++) {
            try {
              params[r.keys[i]] = decodeURIComponent(m[i + 1]);
            } catch {
              throw new HttpError(400, 'Tham số URL không hợp lệ');
            }
          }
          if (r.perm && authGuard) {
            authGuard.requirePerm(req, r.perm === 'login' ? undefined : r.perm);
          }
          const body = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method || '')
            ? await readJson(req, r.maxBodyBytes)
            : undefined;
          const out = await r.handler({ req, res, params, query: Object.fromEntries(url.searchParams), body });
          if (!res.writableEnded && !res.headersSent) sendJson(res, out === undefined ? 204 : 200, out);
        } catch (err) {
          sendError(res, err);
        }
        return true;
      }
      return false;
    },
  };
}

export type ApiRouter = ReturnType<typeof createRouter>;

export function sendJson(res: ServerResponse, status: number, obj?: unknown): void {
  if (status === 204) {
    res.writeHead(204);
    res.end();
    return;
  }
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(body);
}

export function sendError(res: ServerResponse, err: any): void {
  if (res.headersSent) {
    res.destroy();
    return;
  }
  if (err instanceof HttpError) return sendJson(res, err.status, { error: err.message, details: err.details });
  if (err?.name === 'VinteoApiError') {
    return sendJson(res, err.httpStatus === 422 ? 422 : 502, {
      error: err.message,
      details: err.fieldErrors,
      mcuStatus: err.httpStatus,
    });
  }
  console.error(err);
  const details = process.env.NODE_ENV === 'production' ? undefined : String(err?.message || err);
  sendJson(res, 500, { error: 'Lỗi máy chủ', ...(details ? { details } : {}) });
}

async function readJson(req: AuthedRequest, limit = 1 << 20): Promise<any> {
  if (req.body !== undefined) return req.body;
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const c of req) {
    const buf = Buffer.isBuffer(c) ? c : Buffer.from(c);
    size += buf.length;
    if (size > limit) throw new HttpError(413, 'Dữ liệu gửi lên quá lớn');
    chunks.push(buf);
  }
  const text = Buffer.concat(chunks).toString('utf8');
  req.rawBody = text;
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(400, 'Dữ liệu JSON không hợp lệ');
  }
}

export function need(obj: Record<string, any> | undefined, ...keys: string[]): void {
  for (const k of keys) {
    if (obj?.[k] === undefined || obj?.[k] === null || obj?.[k] === '') {
      throw new HttpError(400, `Thiếu trường "${k}"`);
    }
  }
}
