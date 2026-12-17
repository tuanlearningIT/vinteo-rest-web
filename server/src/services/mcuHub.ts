// Keeps a live picture of every MCU and pushes changes to the browsers over SSE.
import { VinteoAdapter } from '../mcu/vinteo/VinteoAdapter.ts';
import { panelCount } from '../../../shared/mosaics.ts';
import type { McuConfig } from '../types/server.ts';

const strip = <T extends Record<string, any>>(item: T): Omit<T, 'raw'> => {
  const { raw: _raw, ...rest } = item;
  return rest;
};

const EPHEMERAL_WEBRTC_ID_RE = /^SIP\/[^/]+-0x[0-9a-f]+$/i;
const EPHEMERAL_INCOMING_IP_ID_RE = /^(?:H323|SIP)\/(?:\d{1,3}\.){3}\d{1,3}-\d+$/i;
const isEphemeralParticipantId = (id: unknown): boolean => {
  const s = String(id ?? '');
  return EPHEMERAL_WEBRTC_ID_RE.test(s) || EPHEMERAL_INCOMING_IP_ID_RE.test(s);
};

// Volatile telemetry keys ignored during structural SSE diffing so >100-participant rooms
// do not broadcast full payloads every 3s on minor bitrate/jitter/duration ticks.
const VOLATILE_DIFF_KEYS = new Set([
  'duration',
  'durationSec',
  'jitterBuffer',
  'jitterMs',
  'txBitrate',
  'rxBitrate',
  'bitrate',
  'txFPS',
  'rxFPS',
  'fps',
  'rxLossPct',
  'txLossPct',
  'loss',
]);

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
  dismissedParticipants: Map<string, Set<string>>;
  private inFlightList: Map<string, Promise<any>>;
  private inFlightConf: Map<string, Promise<any>>;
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
    this.dismissedParticipants = new Map();
    this.inFlightList = new Map();
    this.inFlightConf = new Map();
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
    return [...this.mcus.values()].map((m) => {
      const parsed = new URL(m.cfg.baseUrl);
      return {
        id: m.cfg.id,
        name: m.cfg.name || m.cfg.id,
        vendor: 'Vinteo',
        host: parsed.host,
        baseUrl: parsed.origin,
        status: m.status,
        capabilities: m.adapter.capabilities,
        monitor: { displayName: m.cfg.monitor?.displayName || 'Giám sát' },
      };
    });
  }

  snapshotConferences(mcuId: string) { return this.get(mcuId).conferences; }
  snapshotConference(mcuId: string, confId: string) { return this.get(mcuId).confs.get(confId)?.data ?? null; }

  invalidateDirectory(mcuId: string): void {
    const m = this.mcus.get(mcuId);
    if (m) m.directory = null;
  }

  async refreshConferences(mcuId: string) {
    const existing = this.inFlightList.get(mcuId);
    if (existing) return existing;
    const task = (async () => {
      const m = this.get(mcuId);
      try {
        const [{ items }, version] = await Promise.all([
          m.adapter.listConferences({ limit: 500 }),
          m.status.version ? Promise.resolve(m.status.version) : m.adapter.getVersion().catch(() => null),
        ]);
        m.conferences = items.map(strip);
        const liveIds = new Set(m.conferences.map((c: any) => String(c.id)));
        for (const cid of [...m.confs.keys()]) {
          if (!liveIds.has(String(cid))) {
            m.confs.delete(cid);
            this.dismissedParticipants.delete(`${mcuId}:${cid}`);
          }
        }
        this.#setStatus(m, { ok: true, error: null, version });
        const hash = JSON.stringify(m.conferences);
        if (hash !== m.confsHash) { m.confsHash = hash; this.sse.send('conferences', { mcu: mcuId, items: m.conferences }, (c: any) => c.hasPerm('console')); }
      } catch (e: any) {
        this.#setStatus(m, { ok: false, error: e.message });
      }
      return m.conferences;
    })().finally(() => {
      this.inFlightList.delete(mcuId);
    });
    this.inFlightList.set(mcuId, task);
    return task;
  }

  dismissParticipants(mcuId: string, confId: string, ids: string[]): void {
    if (!ids.length) return;
    const key = `${mcuId}:${confId}`;
    let set = this.dismissedParticipants.get(key);
    if (!set) {
      set = new Set();
      this.dismissedParticipants.set(key, set);
    }
    for (const id of ids) set.add(String(id));
  }

  async refreshConference(mcuId: string, confId: string) {
    const key = `${mcuId}:${confId}`;
    const existing = this.inFlightConf.get(key);
    if (existing) return existing;
    const task = (async () => {
      const m = this.get(mcuId);
      const [conference, parts, layout] = await Promise.all([
        m.adapter.getConference(confId),
        m.adapter.listAllParticipants(confId),
        m.adapter.getLayout(confId).catch(() => null),
      ]);
      const dismissed = this.dismissedParticipants.get(key);
      if (dismissed) {
        const present = new Map<string, boolean>(parts.items.map((p: any) => [String(p.id), !!p.online]));
        for (const id of [...dismissed]) {
          if (!present.has(id) || present.get(id) === true) dismissed.delete(id);
        }
        if (dismissed.size === 0) this.dismissedParticipants.delete(key);
      }
      const visibleParticipants = parts.items
        .filter((p: any) => p.online || (!isEphemeralParticipantId(p.id) && !dismissed?.has(String(p.id))))
        .map(strip);
      const hasExplicitSpeaker = visibleParticipants.some((p: any) => p.speaking);
      const mainOnScreenId = Array.isArray(layout?.onScreen) ? layout.onScreen[0] : null;
      if (!hasExplicitSpeaker && mainOnScreenId && !layout?.cells?.[0]) {
        const mainPart = visibleParticipants.find(
          (p: any) => String(p.id) === String(mainOnScreenId) && p.online && p.media?.mic !== false
        );
        if (mainPart) mainPart.speaking = true;
      }
      const n = Math.max(panelCount(layout?.layout), lastSet(layout?.cells) + 1);
      const onScreen = Array.isArray(layout?.onScreen)
        ? (n > 0 ? layout.onScreen.slice(0, n) : layout.onScreen)
        : null;
      const trimmedLayout = layout ? { mosaic: layout.layout, cells: layout.cells.slice(0, n), onScreen } : null;
      const cleanConf = strip(conference);

      const hashNonVolatile = (v: unknown) =>
        JSON.stringify(v, (key, val) => (VOLATILE_DIFF_KEYS.has(key) ? undefined : val));

      const confHash = hashNonVolatile(cleanConf);
      const layoutHash = hashNonVolatile(trimmedLayout);
      const partHashes = new Map<string, { item: any; hash: string }>();
      const order: string[] = [];
      for (const p of visibleParticipants) {
        const pid = String(p.id);
        order.push(pid);
        partHashes.set(pid, { item: p, hash: hashNonVolatile(p) });
      }
      const hash = `${confHash}\n${layoutHash}\n${order.map((pid) => `${pid}:${partHashes.get(pid)!.hash}`).join('\n')}`;

      const prev = m.confs.get(confId);
      const now = Date.now();
      const changed = !prev || prev.hash !== hash;
      const periodicFullSync = !prev || now - prev.fullSyncAt >= 60_000;
      const nextSeq = changed || periodicFullSync ? (prev?.seq ?? 0) + 1 : prev.seq;

      const data = {
        id: confId,
        mcu: mcuId,
        conf: confId,
        seq: nextSeq,
        conference: cleanConf,
        participants: visibleParticipants,
        layout: trimmedLayout,
      };

      const nextFullSyncAt = periodicFullSync ? now : prev.fullSyncAt;
      m.confs.set(confId, {
        data,
        hash,
        confHash,
        layoutHash,
        seq: nextSeq,
        partHashes,
        order,
        at: changed || periodicFullSync ? now : prev.at,
        fullSyncAt: nextFullSyncAt,
      });

      if (changed || periodicFullSync) {
        const filterWatchers = (c: any) => c.hasPerm('console') && c.watch === key;
        if (!prev || periodicFullSync) {
          this.sse.send('conference', data, filterWatchers);
        } else {
          const added: any[] = [];
          const updated: any[] = [];
          const removed: string[] = [];

          for (const [pid, entry] of partHashes) {
            const prevEntry = prev.partHashes?.get(pid);
            if (!prevEntry) added.push(entry.item);
            else if (prevEntry.hash !== entry.hash) updated.push(entry.item);
          }
          if (prev.partHashes) {
            for (const pid of prev.partHashes.keys()) {
              if (!partHashes.has(pid)) removed.push(pid);
            }
          }

          const deltaCount = added.length + updated.length + removed.length;
          const prevCount = prev.order?.length ?? 0;
          const maxDeltaForIncremental = Math.max(1, Math.floor(prevCount * 0.4));

          if (deltaCount > maxDeltaForIncremental) {
            m.confs.get(confId).fullSyncAt = now;
            this.sse.send('conference', data, filterWatchers);
          } else {
            const orderChanged =
              !Array.isArray(prev.order) ||
              order.length !== prev.order.length ||
              order.some((pid, i) => prev.order[i] !== pid);
            const confChanged = prev.confHash !== confHash;
            const layoutChanged = prev.layoutHash !== layoutHash;

            const delta: Record<string, any> = {
              id: confId,
              mcu: mcuId,
              conf: confId,
              seq: nextSeq,
            };
            if (added.length) delta.added = added;
            if (updated.length) delta.updated = updated;
            if (removed.length) delta.removed = removed;
            if (orderChanged) delta.order = order;
            if (confChanged) delta.conference = cleanConf;
            if (layoutChanged) delta.layout = trimmedLayout;

            this.sse.send('conferenceDelta', delta, filterWatchers);
          }
        }
      }

      const row = m.conferences.find((c: any) => c.id === confId);
      if (row) {
        let rowChanged = false;
        if (row.recording !== cleanConf.recording) {
          row.recording = cleanConf.recording;
          rowChanged = true;
        }
        if (row.lecturerMode !== cleanConf.lecturerMode) {
          row.lecturerMode = cleanConf.lecturerMode;
          rowChanged = true;
        }
        if (row.locked !== cleanConf.locked || row.openConference !== cleanConf.openConference) {
          row.locked = cleanConf.locked;
          row.openConference = cleanConf.openConference;
          row.pin = cleanConf.pin;
          rowChanged = true;
        }
        if (rowChanged) {
          m.confsHash = JSON.stringify(m.conferences);
          this.sse.send('conferences', { mcu: mcuId, items: m.conferences }, (c: any) => c.hasPerm('console'));
        }
        if (row.active !== cleanConf.active || row.participantsOnline !== visibleParticipants.filter((p: any) => p.online).length) {
          this.scheduleListRefresh(mcuId);
        }
      }
      return data;
    })().finally(() => {
      this.inFlightConf.delete(key);
    });
    this.inFlightConf.set(key, task);
    return task;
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
    const { items } = await m.adapter.listAllAccounts({ pageSize: 500 });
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
        void this.auditWrite(user ?? null, action, detail ?? null, {
          mcu,
          conf: conf ?? null,
          ok: !error,
          error: errMsg,
        }).catch((e: any) => {
          this.log.error?.('audit write failed', e?.message || e);
        });
      } else {
        void this.store
          .addAudit({ user: user ?? null, mcu, conf: conf ?? null, action, detail: detail ?? null, ok: !error, error: errMsg })
          .then((entry: any) => {
            if (entry) this.sse.send('audit', entry, (c: any) => c.hasPerm('audit.view'));
          })
          .catch((e: any) => {
            this.log.error?.('audit write failed', e?.message || e);
          });
      }
      if (conf && conf !== '-') this.scheduleRefresh(mcu, conf, 150);
      if (!conf || conf === '-' || /conference|start|stop/.test(action)) this.scheduleListRefresh(mcu);
    }
  }

  onWebhook(mcuId: string, evt: any): void {
    this.sse.send('mcuEvent', evt, (c: any) => c.hasPerm('console'));
    if (evt.conferenceId) this.scheduleRefresh(mcuId, evt.conferenceId, 100);
    if (evt.type.startsWith('conference.') || evt.type.startsWith('participant.')) this.scheduleListRefresh(mcuId, 300);
    if (evt.type.startsWith('account.')) this.invalidateDirectory(mcuId);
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
