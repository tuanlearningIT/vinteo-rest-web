// Serves the built React app (web/dist) with SPA fallback to index.html.
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
  '.map': 'application/json',
};

export function createStatic(root: string) {
  const base = path.resolve(root);
  const baseWithSep = base.endsWith(path.sep) ? base : base + path.sep;
  return async function serve(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
    if (req.method !== 'GET' && req.method !== 'HEAD') return false;
    const url = new URL(req.url || '/', 'http://local');
    let decodedPath: string;
    try {
      decodedPath = decodeURIComponent(url.pathname);
    } catch {
      return false;
    }
    let file = path.resolve(base, '.' + decodedPath);
    if (file !== base && !file.startsWith(baseWithSep)) return false;
    let st = await stat(file).catch(() => null);
    if (st?.isDirectory()) {
      file = path.join(file, 'index.html');
      st = await stat(file).catch(() => null);
    }
    if (!st) {
      if (path.extname(url.pathname)) return false;
      file = path.join(base, 'index.html');
      st = await stat(file).catch(() => null);
      if (!st) return false;
    }
    const type = TYPES[path.extname(file)] || 'application/octet-stream';
    const immutable = /\/assets\/.+[-.][0-9a-zA-Z_]{8,}\.\w+$/.test(url.pathname);
    res.writeHead(200, {
      'Content-Type': type,
      'Content-Length': st.size,
      'Cache-Control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'SAMEORIGIN',
    });
    if (req.method === 'HEAD') { res.end(); return true; }
    const stream = createReadStream(file);
    stream.on('error', () => {
      if (!res.headersSent) res.writeHead(404);
      if (!res.writableEnded) res.end();
    });
    stream.pipe(res);
    return true;
  };
}
