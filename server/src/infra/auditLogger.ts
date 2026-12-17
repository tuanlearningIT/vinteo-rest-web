// Append-only JSONL Audit Logger (data/audit.log) with 50MB rotation
import { appendFile, mkdir, open, rename, stat, unlink } from 'node:fs/promises';
import path from 'node:path';
import type { AuditLogEntry } from '../types/server.ts';

const MAX_LOG_BYTES = 50 * 1024 * 1024;
const MAX_READ_BYTES = 4 * 1024 * 1024;

export async function createAuditLogger(dataDir: string) {
  await mkdir(dataDir, { recursive: true });
  const logPath = path.join(dataDir, 'audit.log');
  const rotatedPath = path.join(dataDir, 'audit.log.1');
  let writeChain = Promise.resolve();

  async function maybeRotate(): Promise<void> {
    try {
      const s = await stat(logPath);
      if (s.size >= MAX_LOG_BYTES) {
        await unlink(rotatedPath).catch(() => {});
        await rename(logPath, rotatedPath).catch(() => {});
      }
    } catch { /* ignore */ }
  }

  async function write(entry: Partial<AuditLogEntry>): Promise<void> {
    const line = JSON.stringify({
      ts: entry.ts || Date.now(),
      user: entry.user || 'system',
      action: entry.action || 'unknown',
      mcu: entry.mcu || null,
      conf: entry.conf || null,
      detail: entry.detail ?? null,
      ok: entry.ok !== false,
      error: entry.error || null,
    });
    writeChain = writeChain
      .then(async () => {
        await maybeRotate();
        await appendFile(logPath, `${line}\n`, 'utf8');
      })
      .catch(() => {});
    return writeChain;
  }

  async function readTail(): Promise<string | null> {
    let fh;
    try {
      fh = await open(logPath, 'r');
      const st = await fh.stat();
      if (st.size === 0) return '';
      const readLen = Math.min(st.size, MAX_READ_BYTES);
      const start = st.size - readLen;
      const buf = Buffer.allocUnsafe(readLen);
      const { bytesRead } = await fh.read(buf, 0, readLen, start);
      const text = buf.subarray(0, bytesRead).toString('utf8');
      if (start > 0) {
        const firstNl = text.indexOf('\n');
        return firstNl >= 0 ? text.slice(firstNl + 1) : '';
      }
      return text;
    } catch {
      return null;
    } finally {
      await fh?.close().catch(() => {});
    }
  }

  async function list({ limit = 200, search = '', user = '' }: { limit?: number; search?: string; user?: string } = {}): Promise<AuditLogEntry[] | null> {
    await writeChain;
    const raw = await readTail();
    if (raw === null) return null;
    const lines = raw.trim().split('\n').filter(Boolean);
    const q = String(search || '').trim().toLowerCase();
    const u = String(user || '').trim().toLowerCase();
    const max = Math.min(1000, Math.max(1, Math.trunc(Number(limit) || 200)));
    const out: AuditLogEntry[] = [];
    for (let i = lines.length - 1; i >= 0 && out.length < max; i--) {
      try {
        const obj = JSON.parse(lines[i]) as AuditLogEntry;
        if (u && String(obj.user || '').toLowerCase() !== u) continue;
        if (q) {
          const hay = `${obj.user} ${obj.action} ${obj.mcu || ''} ${obj.conf || ''} ${JSON.stringify(obj.detail || '')}`.toLowerCase();
          if (!hay.includes(q)) continue;
        }
        out.push(obj);
      } catch { /* ignore */ }
    }
    return out;
  }

  return { write, list, flush: () => writeChain };
}

export type AuditLogger = Awaited<ReturnType<typeof createAuditLogger>>;
