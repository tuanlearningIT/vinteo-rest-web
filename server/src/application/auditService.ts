// Unified Audit Service — ghi đồng bộ vào audit.log (NDJSON) + store + phát SSE, sửa lỗi split-brain.
import type { AuditLogEntry } from '../types/server.ts';

export interface AuditMeta {
  mcu?: string | null;
  conf?: string | null;
  ok?: boolean;
  error?: string | null;
}

export interface AuditServiceDeps {
  auditLogger: {
    write: (entry: AuditLogEntry) => Promise<void>;
    list: (opts?: { limit?: number; search?: string; user?: string }) => Promise<AuditLogEntry[] | null>;
  };
  store: {
    addAudit: (entry: AuditLogEntry) => Promise<any>;
    listAudit: (limit?: number) => Promise<any[]>;
  };
  onEntry?: (entry: AuditLogEntry) => void;
}

export function createAuditService({ auditLogger, store, onEntry }: AuditServiceDeps) {
  return {
    async write(user: string | null, action: string, detail: unknown, meta: AuditMeta = {}): Promise<AuditLogEntry> {
      const entry: AuditLogEntry = {
        ts: Date.now(),
        user: user || 'system',
        action,
        detail: detail ?? null,
        mcu: meta.mcu ?? null,
        conf: meta.conf ?? null,
        ok: meta.ok !== false,
        error: meta.error ?? null,
      };
      await auditLogger.write(entry).catch(() => {});
      const saved = await store.addAudit(entry).catch(() => entry);
      const out = saved || entry;
      onEntry?.(out);
      return out;
    },

    async list(opts: { limit?: number; search?: string; user?: string } = {}): Promise<AuditLogEntry[]> {
      const limit = Math.min(1000, Math.max(1, Math.trunc(Number(opts.limit) || 200)));
      const fromFile = await auditLogger.list({ limit, search: opts.search, user: opts.user });
      if (fromFile !== null) return fromFile;
      const rows = (await store.listAudit(limit)) as AuditLogEntry[];
      const q = String(opts.search || '').trim().toLowerCase();
      const u = String(opts.user || '').trim().toLowerCase();
      return rows.filter((obj) => {
        if (u && String(obj.user || '').toLowerCase() !== u) return false;
        if (q) {
          const hay = `${obj.user || ''} ${obj.action || ''} ${obj.mcu || ''} ${obj.conf || ''} ${JSON.stringify(obj.detail || '')}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
    },
  };
}

export type AuditService = ReturnType<typeof createAuditService>;
