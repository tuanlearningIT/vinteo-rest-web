// Keeps a live picture of every MCU and pushes changes to the browsers over SSE.
import { VinteoAdapter } from '../mcu/vinteo/VinteoAdapter.ts';
import { panelCount } from '../shared/mosaics.ts';
import type { McuConfig } from '../types/server.ts';

const strip = <T extends Record<string, any>>(item: T): Omit<T, 'raw'> => {
  const { raw: _raw, ...rest } = item;
  return rest;
};

type AuditWriteFn = (
  user: string | null,
  action: string,
  detail: unknown,
  meta?: { mcu?: string | null; conf?: string | null; ok?: boolean; error?: string | null }
) => Promise<unknown>;

export class McuHub {
  sse: any;
  store: any;
  auditWrite?: AuditWriteFn;
  log: Console;
  conferencesMs: number;
  participantsMs: number;
  mcus: Map<string, any>;
  timers: Set<ReturnType<typeof setTimeout>>;
  pending: Map<string, ReturnType<typeof setTimeout>>;
  private stopped = false;

  constructor({
    mcus,
    sse,
    store,
    auditWrite,
    polling = {},
    logger = console,
  }: {
    mcus: McuConfig[];
    sse: any;
    store: any;
    auditWrite?: AuditWriteFn;
    polling?: { conferencesMs?: number; participantsMs?: number };
    logger?: Console;
  }) {
    this.sse = sse;
    this.store = store;
    this.auditWrite = auditWrite;
    this.log = logger;
    this.conferencesMs = polling.conferencesMs ?? 10_000;
    this.participantsMs = polling.participantsMs ?? 3_000;
    this.mcus = new Map();
    for (const cfg of mcus) {
      if ((cfg.vendor || 'vinteo').toLowerCase() !== 'vinteo') {
        this.log.warn?.(`MCU ${cfg.id}: vendor "${cfg.vendor}" chưa có adapter, bỏ qua`);
        continue;
      }
      const adapter = new VinteoAdapter({
        baseUrl: cfg.baseUrl, username: cfg.username, password: cfg.password, apiKey: cfg.apiKey,
        insecureTLS: cfg.insecureTLS, ca: cfg.ca, timeoutMs: cfg.timeoutMs,
        logger: (lvl, msg) => (lvl === 'warn' || lvl === 'error') && this.log.warn?.(`[${cfg.id}] ${msg}`),
      });
      this.mcus.set(cfg.id, { cfg, adapter, status: { ok: null, error: null, version: null, at: null }, conferences: [], confs: new Map(), confsHash: '', directory: null });
    }
    this.timers = new Set();
    this.pending = new Map();
  }

  async start(): Promise<void> {
    this.stopped = false;
    for (const id of this.mcus.keys()) {
      this.#loop(() => this.refreshConferences(id), this.conferencesMs);
    }
    this.#loop(() => this.refreshWatched(), this.participantsMs);
    await Promise.all([...this.mcus.keys()].map((id) => this.refreshConferences(id)));
  }

  async stop(): Promise<void> {
    this.stopped = true;
    for (const t of this.timers) clearTimeout(t);
    this.timers.clear();
    for (const t of this.pending.values()) clearTimeout(t);
    this.pending.clear();
    await Promise.all([...this.mcus.values()].map((m) => m.adapter.client.close()));
  }

  #loop(fn: () => Promise<any>, ms: number): void {
    const schedule = () => {
      if (this.stopped) return;
      const t = setTimeout(async () => {
        this.timers.delete(t);
        if (this.stopped) return;
        try { await fn(); } catch { /* reported via status */ }
        schedule();
      }, ms);
      t.unref?.();
      this.timers.add(t);
    };
    schedule();
  }

  get(mcuId: string) {
    const m = this.mcus.get(mcuId);
    if (!m) {
      const e: any = new Error(`Không có MCU "${mcuId}"`);
      e.status = 404;
      throw e;
    }
    return m;
  }

  listMcus() {
    return [...this.mcus.values()].map((m) => ({
      id: m.cfg.id,
      name: m.cfg.name || m.cfg.id,
      vendor: 'Vinteo',
      host: new URL(m.cfg.baseUrl).host,
      status: m.status,
      capabilities: m.adapter.capabilities,
      monitor: { displayName: m.cfg.monitor?.displayName || 'Giám sát' },
    }));
  }

  snapshotConferences(mcuId: string) { return this.get(mcuId).conferences; }
  snapshotConference(mcuId: string, confId: string) { return this.get(mcuId).confs.get(confId)?.data ?? null; }

  async refreshConferences(mcuId: string) {
    const m = this.get(mcuId);
    try {
      const [{ items }, version] = await Promise.all([
        m.adapter.listConferences({ limit: 500 }),
        m.status.version ? Promise.resolve(m.status.version) : m.adapter.getVersion().catch(() => null),
      ]);
      m.conferences = items.map(strip);
      this.#setStatus(m, { ok: true, error: null, version });
      const hash = JSON.stringify(m.conferences);
      if (hash !== m.confsHash) { m.confsHash = hash; this.sse.send('conferences', { mcu: mcuId, items: m.conferences }, (c: any) => c.hasPerm('console')); }
    } catch (e: any) {
      this.#setStatus(m, { ok: false, error: e.message });
    }
    return m.conferences;
  }

  async refreshConference(mcuId: string, confId: string) {
    const m = this.get(mcuId);
    const [conference, parts, layout] = await Promise.all([
      m.adapter.getConference(confId),
      m.adapter.listParticipants(confId, { limit: 500 }),
      m.adapter.getLayout(confId).catch(() => null),
    ]);
    const n = Math.max(panelCount(layout?.layout), lastSet(layout?.cells) + 1);
    const data = {
      mcu: mcuId,
      conf: confId,
      conference: strip(conference),
      participants: parts.items.map(strip),
      layout: layout ? { mosaic: layout.layout, cells: layout.cells.slice(0, n), onScreen: layout.onScreen ?? null } : null,
      detail: {
        id: confId,
        participants: parts.items.map(strip),
        layout: layout ? { mosaic: layout.layout, cells: layout.cells.slice(0, n), onScreen: layout.onScreen ?? null } : null,
      },
    };
    const prev = m.confs.get(confId);
    const hash = JSON.stringify(data);
    m.confs.set(confId, { data, hash, at: Date.now() });
    if (!prev || prev.hash !== hash) this.sse.send('conference', data, (c: any) => c.hasPerm('console') && c.watch === `${mcuId}:${confId}`);
    const row = m.conferences.find((c: any) => c.id === confId);
    if (row) {
      let rowChanged = false;
      if (row.recording !== data.conference.recording) {
        row.recording = data.conference.recording;
        rowChanged = true;
      }
      if (row.lecturerMode !== data.conference.lecturerMode) {
        row.lecturerMode = data.conference.lecturerMode;
        rowChanged = true;
      }
      if (rowChanged) {
        m.confsHash = JSON.stringify(m.conferences);
        this.sse.send('conferences', { mcu: mcuId, items: m.conferences }, (c: any) => c.hasPerm('console'));
      }
      if (row.active !== data.conference.active || row.participantsOnline !== data.participants.filter((p: any) => p.online).length) {
        this.scheduleListRefresh(mcuId);
      }
    }
    return data;
  }

  async refreshWatched(): Promise<void> {
    const keys: Set<string> = this.sse.watched();
    await Promise.all([...keys].map(async (k) => {
      const [mcuId, confId] = k.split(':');
      if (!this.mcus.has(mcuId)) return;
      try { await this.refreshConference(mcuId, confId); } catch (e: any) {
        const msg = e?.message || String(e);
        this.sse.send('mcuError', { mcu: mcuId, conf: confId, error: msg, message: msg }, (c: any) => c.hasPerm('console') && c.watch === k);
      }
    }));
  }

  scheduleRefresh(mcuId: string, confId: string, delay = 250): void {
    const key = `${mcuId}:${confId}`;
    clearTimeout(this.pending.get(key));
    const t = setTimeout(() => { this.pending.delete(key); this.refreshConference(mcuId, confId).catch(() => {}); }, delay);
    t.unref?.();
    this.pending.set(key, t);
  }

  scheduleListRefresh(mcuId: string, delay = 400): void {
    const key = `${mcuId}:*`;
    clearTimeout(this.pending.get(key));
    const t = setTimeout(() => { this.pending.delete(key); this.refreshConferences(mcuId).catch(() => {}); }, delay);
    t.unref?.();
    this.pending.set(key, t);
  }

  async directory(mcuId: string, { force = false } = {}) {
    const m = this.get(mcuId);
    if (!force && m.directory && Date.now() - m.directory.at < 60_000) return m.directory.items;
    const { items } = await m.adapter.listAccounts({ limit: 5000 });
    m.directory = { items, at: Date.now() };
    return items;
  }

  async act({ mcu, conf, action, detail, user }: { mcu: string; conf?: string; action: string; detail?: any; user?: string | null }, fn: (adapter: VinteoAdapter) => Promise<any>) {
    const m = this.get(mcu);
    let result: any;
    let error: any = null;
    try {
      result = await fn(m.adapter);
      return result ?? { ok: true };
    } catch (e) {
      error = e;
      throw e;
    } finally {
      const errMsg = error ? (error instanceof Error ? error.message : String(error)) : null;
      if (this.auditWrite) {
        await this.auditWrite(user ?? null, action, detail ?? null, {
          mcu,
          conf: conf ?? null,
          ok: !error,
          error: errMsg,
        }).catch((e: any) => {
          this.log.error?.('audit write failed', e?.message || e);
        });
      } else {
        const entry = await this.store
          .addAudit({ user: user ?? null, mcu, conf: conf ?? null, action, detail: detail ?? null, ok: !error, error: errMsg })
          .catch((e: any) => {
            this.log.error?.('audit write failed', e?.message || e);
            return null;
          });
        if (entry) this.sse.send('audit', entry, (c: any) => c.hasPerm('audit.view'));
      }
      if (conf && conf !== '-') this.scheduleRefresh(mcu, conf, 150);
      if (!conf || conf === '-' || /conference|start|stop/.test(action)) this.scheduleListRefresh(mcu);
    }
  }

  onWebhook(mcuId: string, evt: any): void {
    this.sse.send('mcuEvent', evt, (c: any) => c.hasPerm('console'));
    if (evt.conferenceId) this.scheduleRefresh(mcuId, evt.conferenceId, 100);
    if (evt.type.startsWith('conference.') || evt.type.startsWith('participant.')) this.scheduleListRefresh(mcuId, 300);
    if (evt.type.startsWith('account.')) { const m = this.mcus.get(mcuId); if (m) m.directory = null; }
  }

  #setStatus(m: any, patch: any): void {
    const before = JSON.stringify([m.status.ok, m.status.error, m.status.version]);
    m.status = { ...m.status, ...patch, at: new Date().toISOString() };
    if (before !== JSON.stringify([m.status.ok, m.status.error, m.status.version])) {
      this.sse.send('mcuStatus', { mcu: m.cfg.id, status: m.status }, (c: any) => c.hasPerm('console'));
    }
  }
}

function lastSet(cells: Array<string | null> = []): number {
  for (let i = cells.length - 1; i >= 0; i--) if (cells[i] != null) return i;
  return -1;
}
