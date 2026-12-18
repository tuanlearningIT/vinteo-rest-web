// Keeps a live picture of every MCU and pushes changes to the browsers over SSE.
import { VinteoAdapter } from '../mcu/vinteo/VinteoAdapter.ts';
import { panelCount } from '../../../shared/mosaics.ts';
import type { McuConfig } from '../types/server.ts';

const strip = <T extends Record<string, any>>(item: T): Omit<T, 'raw'> => {
  const { raw: _raw, ...rest } = item;
  return rest;
};

const EPHEMERAL_WEBRTC_ID_RE = /^(?:(?:WS|WEBRTC)\/[^/]+-(?:0x)?[0-9a-f]{4,}|(?:SIP|PJSIP)\/[^/]+-0x[0-9a-f]{8,})$/i;

export const isEphemeralBrowserParticipant = (p: any): boolean => {
  if (!p) return false;
  const id = String(p.id ?? '');
  const proto = String(p.protocol ?? '').toUpperCase();
  if (EPHEMERAL_WEBRTC_ID_RE.test(id)) return true;
  if (proto === 'WS') return true;
  if (
    (proto === 'WEBRTC' || String(p.clientType ?? '').toLowerCase() === 'webrtc') &&
    (p.isAnonymous || /^(?:\d{1,3}\.){3}\d{1,3}(?::\d+)?$/.test(stripProtoPrefix(id)))
  ) {
    return true;
  }
  return false;
};

export const stripProtoPrefix = (id: unknown): string =>
  String(id ?? '')
    .trim()
    .replace(/^(?:SIP|PJSIP|H323|OOH323|WS|WEBRTC|RTMP)\//i, '')
    .replace(/^ip\$/i, '');

export function canonicalCallTargetId(id: unknown): string {
  let bare = stripProtoPrefix(id);
  // Strip Vinteo / Asterisk channel suffixes: -0x7f1a, -0000001a, -12345
  bare = bare.replace(/-0x[0-9a-f]+$/i, '');
  bare = bare.replace(/^((?:\d{1,3}\.){3}\d{1,3})(?::\d+)?-(?:[0-9a-f]+)$/i, '$1');
  bare = bare.replace(/^((?:\d{1,3}\.){3}\d{1,3}):\d+$/, '$1');
  bare = bare.replace(/^(.+)-[0-9a-f]{6,}$/i, '$1');
  return bare;
}

const RECENT_DISCONNECT_TTL_MS = 20_000;
const ACTIVE_DIAL_TTL_MS = 60_000;

interface RecentDisconnectEntry {
  at: number;
  autoKilled: Set<string>;
}

interface ActiveDialEntry {
  address: string;
  protocol: string;
  startedAt: number;
}

export interface RetainedParticipant {
  id: string;
  name: string;
  protocol: string;
  isExternal: boolean;
  at: number;
}

const EXTERNAL_ADDR_RE = /^(?:\d{1,3}\.){3}\d{1,3}(?::\d+)?$/;

export function isExternalCallTargetId(rawId: string): boolean {
  const s = String(rawId ?? '').trim();
  if (!s) return false;
  if (/^(?:SIP|PJSIP|H323|OOH323)\//i.test(s)) return true;
  const bare = stripProtoPrefix(s);
  return EXTERNAL_ADDR_RE.test(bare) || bare.includes('@') || bare.includes('.');
}

function cleanRetainedEntry(rawId: string, protocol?: string): {
  id: string;
  canon: string;
  protocol: string;
  isExternal: boolean;
} {
  const s = String(rawId ?? '').trim();
  const canon = canonicalCallTargetId(s);
  const protoRaw = String(protocol ?? '').trim().toUpperCase();
  const inferredProto =
    protoRaw === 'H323' || protoRaw === 'H.323' || protoRaw === 'OOH323'
      ? 'H323'
      : protoRaw === 'SIP' || protoRaw === 'PJSIP'
        ? 'SIP'
        : /^(?:H323|OOH323)\//i.test(s)
          ? 'H323'
          : /^(?:SIP|PJSIP)\//i.test(s)
            ? 'SIP'
            : protoRaw || 'SIP';
  const isExternal = isExternalCallTargetId(s);
  const id = isExternal && canon ? `${inferredProto === 'H323' ? 'H323' : 'SIP'}/${canon}` : canon || s;
  return { id, canon: canon || s, protocol: inferredProto, isExternal };
}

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
  private retainedParticipants: Map<string, Map<string, RetainedParticipant>>;
  private dismissedFloorRequests: Map<string, Map<string, { ts: number | null; at: number }>>;
  private recentDisconnects: Map<string, RecentDisconnectEntry>;
  private activeDials: Map<string, ActiveDialEntry>;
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
    this.retainedParticipants = new Map();
    this.dismissedFloorRequests = new Map();
    this.recentDisconnects = new Map();
    this.activeDials = new Map();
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
    this.retainedParticipants.clear();
    this.dismissedFloorRequests.clear();
    this.recentDisconnects.clear();
    this.activeDials.clear();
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
            this.retainedParticipants.delete(`${mcuId}:${cid}`);
            this.dismissedFloorRequests.delete(`${mcuId}:${cid}`);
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

  retainParticipant(
    mcuId: string,
    confId: string,
    info: { id: string; name?: string; protocol?: string; isExternal?: boolean }
  ): void {
    const rawId = String(info.id ?? '').trim();
    if (!rawId) return;
    const protoUpper = String(info.protocol ?? '').trim().toUpperCase();
    if (protoUpper === 'WS' || EPHEMERAL_WEBRTC_ID_RE.test(rawId)) return;

    const { id, canon, protocol, isExternal } = cleanRetainedEntry(rawId, info.protocol);
    if (!canon) return;
    const key = `${mcuId}:${confId}`;
    const dismissed = this.dismissedParticipants.get(key);
    if (dismissed) {
      dismissed.delete(rawId);
      dismissed.delete(id);
      dismissed.delete(canon);
      if (dismissed.size === 0) this.dismissedParticipants.delete(key);
    }

    let map = this.retainedParticipants.get(key);
    if (!map) {
      map = new Map();
      this.retainedParticipants.set(key, map);
    }
    const existing = map.get(canon);
    const incomingName = String(info.name ?? '').trim();
    const isGenericIncoming =
      !incomingName || incomingName === rawId || incomingName === id || incomingName === canon;
    const bestName =
      !isGenericIncoming
        ? incomingName
        : existing?.name && existing.name !== existing.id && existing.name !== canon
          ? existing.name
          : incomingName || canon;
    map.set(canon, {
      id,
      name: bestName,
      protocol: protocol || existing?.protocol || 'SIP',
      isExternal: info.isExternal ?? isExternal,
      at: Date.now(),
    });
  }

  forgetRetainedParticipants(mcuId: string, confId: string, ids: string[]): void {
    if (!ids.length) return;
    const key = `${mcuId}:${confId}`;
    const map = this.retainedParticipants.get(key);
    if (!map) return;
    for (const raw of ids) {
      const s = String(raw ?? '').trim();
      if (!s) continue;
      const canon = canonicalCallTargetId(s);
      map.delete(s);
      if (canon) map.delete(canon);
      for (const [k, v] of [...map.entries()]) {
        if (v.id === s || k === canon) map.delete(k);
      }
    }
    if (map.size === 0) this.retainedParticipants.delete(key);
  }

  getRetainedParticipant(mcuId: string, confId: string, rawId: string): RetainedParticipant | null {
    const s = String(rawId ?? '').trim();
    if (!s) return null;
    const map = this.retainedParticipants.get(`${mcuId}:${confId}`);
    if (!map) return null;
    const canon = canonicalCallTargetId(s);
    if (canon && map.has(canon)) return map.get(canon)!;
    for (const entry of map.values()) {
      if (entry.id === s) return entry;
    }
    return null;
  }

  dismissParticipants(mcuId: string, confId: string, ids: string[]): void {
    if (!ids.length) return;
    this.forgetRetainedParticipants(mcuId, confId, ids);
    const key = `${mcuId}:${confId}`;
    let set = this.dismissedParticipants.get(key);
    if (!set) {
      set = new Set();
      this.dismissedParticipants.set(key, set);
    }
    for (const raw of ids) {
      const s = String(raw ?? '').trim();
      if (!s) continue;
      set.add(s);
      if (!EPHEMERAL_WEBRTC_ID_RE.test(s)) {
        const canon = canonicalCallTargetId(s);
        if (canon) set.add(canon);
      }
    }
  }

  undismissParticipants(mcuId: string, confId: string, ids: string[]): void {
    if (!ids.length) return;
    const key = `${mcuId}:${confId}`;
    const set = this.dismissedParticipants.get(key);
    if (!set) return;
    for (const raw of ids) {
      const s = String(raw ?? '').trim();
      if (!s) continue;
      set.delete(s);
      if (!EPHEMERAL_WEBRTC_ID_RE.test(s)) {
        const canon = canonicalCallTargetId(s);
        if (canon) set.delete(canon);
      }
    }
    if (set.size === 0) this.dismissedParticipants.delete(key);
  }

  dismissFloorRequests(mcuId: string, confId: string, ids: string[]): void {
    if (!ids.length) return;
    const key = `${mcuId}:${confId}`;
    let map = this.dismissedFloorRequests.get(key);
    if (!map) {
      map = new Map();
      this.dismissedFloorRequests.set(key, map);
    }
    const cachedParts: any[] = this.snapshotConference(mcuId, confId)?.participants ?? [];
    const byId = new Map<string, any>(cachedParts.map((p: any) => [String(p.id), p]));
    const now = Date.now();
    for (const raw of ids) {
      const pid = String(raw ?? '').trim();
      if (!pid) continue;
      const existing = byId.get(pid);
      const ts = existing && typeof existing.requestWordTs === 'number' ? existing.requestWordTs : null;
      map.set(pid, { ts, at: now });
    }
  }

  markDisconnected(mcuId: string, confId: string, ids: string[]): void {
    if (!ids.length) return;
    const now = Date.now();
    if (this.recentDisconnects.size > 0) {
      for (const [k, entry] of this.recentDisconnects) {
        if (now - entry.at > RECENT_DISCONNECT_TTL_MS) this.recentDisconnects.delete(k);
      }
    }
    for (const raw of ids) {
      const s = String(raw ?? '').trim();
      if (!s) continue;
      const keyPart = EPHEMERAL_WEBRTC_ID_RE.test(s) ? `exact:${s}` : canonicalCallTargetId(s);
      if (!keyPart) continue;
      this.recentDisconnects.set(`${mcuId}:${confId}:${keyPart}`, { at: now, autoKilled: new Set() });
    }
  }

  clearDisconnected(mcuId: string, confId: string, ids: string[]): void {
    if (!ids.length) return;
    for (const raw of ids) {
      const s = String(raw ?? '').trim();
      if (!s) continue;
      const keyPart = EPHEMERAL_WEBRTC_ID_RE.test(s) ? `exact:${s}` : canonicalCallTargetId(s);
      if (!keyPart) continue;
      this.recentDisconnects.delete(`${mcuId}:${confId}:${keyPart}`);
    }
  }

  registerActiveDial(mcuId: string, confId: string, address: string, protocol: string): void {
    const canon = canonicalCallTargetId(address);
    if (!canon) return;
    const now = Date.now();
    if (this.activeDials.size > 0) {
      for (const [k, entry] of this.activeDials) {
        if (now - entry.startedAt > ACTIVE_DIAL_TTL_MS) this.activeDials.delete(k);
      }
    }
    const protoUpper = String(protocol || 'SIP').toUpperCase();
    const normProto = protoUpper === 'H323' || protoUpper === 'H.323' ? 'H323' : 'SIP';
    this.activeDials.set(`${mcuId}:${confId}:${canon}`, {
      address: stripProtoPrefix(address),
      protocol: normProto,
      startedAt: now,
    });
  }

  unregisterActiveDial(mcuId: string, confId: string, address: string): void {
    const canon = canonicalCallTargetId(address);
    if (!canon) return;
    this.activeDials.delete(`${mcuId}:${confId}:${canon}`);
  }

  getActiveDisconnect(mcuId: string, confId: string, id: string, opts?: { exactOnly?: boolean }): RecentDisconnectEntry | null {
    const s = String(id ?? '').trim();
    if (!s) return null;
    const exactOnly = opts?.exactOnly || EPHEMERAL_WEBRTC_ID_RE.test(s);
    const keyPart = exactOnly ? `exact:${s}` : canonicalCallTargetId(s);
    if (!keyPart) return null;
    const key = `${mcuId}:${confId}:${keyPart}`;
    const entry = this.recentDisconnects.get(key);
    if (!entry) return null;
    if (Date.now() - entry.at > RECENT_DISCONNECT_TTL_MS) {
      this.recentDisconnects.delete(key);
      return null;
    }
    return entry;
  }

  wasDisconnectedSince(mcuId: string, confId: string, id: string, sinceMs: number): boolean {
    const entry = this.getActiveDisconnect(mcuId, confId, id);
    return !!entry && entry.at >= sinceMs;
  }

  async resolveDisconnectPlan(
    mcuId: string,
    confId: string,
    adapter: VinteoAdapter,
    rawIds: string[]
  ): Promise<{ live: string[]; fallback: string[] }> {
    const cleaned = [...new Set(rawIds.map((r) => String(r ?? '').trim()).filter(Boolean))];
    if (!cleaned.length) return { live: [], fallback: [] };

    const cachedParts: any[] = this.snapshotConference(mcuId, confId)?.participants ?? [];
    const cachedOnlineExact = new Set(cachedParts.filter((p: any) => p.online).map((p: any) => String(p.id)));
    if (cleaned.every((id) => cachedOnlineExact.has(id))) {
      return { live: cleaned, fallback: [] };
    }

    const liveResp = await adapter.listAllParticipants(confId).catch(() => null);
    const allParts: any[] = liveResp?.items?.length ? liveResp.items : cachedParts;

    const live: string[] = [];
    const fallback: string[] = [];
    const seenLive = new Set<string>();
    const seenFallback = new Set<string>();
    const pushLive = (id: string) => {
      if (!seenLive.has(id)) {
        seenLive.add(id);
        live.push(id);
      }
    };
    const pushFallback = (id: string) => {
      if (id && !seenLive.has(id) && !seenFallback.has(id)) {
        seenFallback.add(id);
        fallback.push(id);
      }
    };

    const now = Date.now();
    for (const reqId of cleaned) {
      const reqBare = stripProtoPrefix(reqId);
      const reqCanon = canonicalCallTargetId(reqId);
      const reqIsEphemeralWs = EPHEMERAL_WEBRTC_ID_RE.test(reqId);
      let matched = false;
      for (const p of allParts) {
        const pid = String(p.id);
        if (pid === reqId) {
          pushLive(pid);
          matched = true;
          continue;
        }
        // Never match an ephemeral browser/Live-Monitor session by bare IP when disconnecting an H.323/SIP endpoint
        if (reqIsEphemeralWs || isEphemeralBrowserParticipant(p)) continue;
        if (stripProtoPrefix(pid) === reqBare || canonicalCallTargetId(pid) === reqCanon) {
          pushLive(pid);
          matched = true;
        }
      }
      if (!matched) {
        const dialKey = `${mcuId}:${confId}:${reqCanon}`;
        const activeDial = this.activeDials.get(dialKey);
        const validDial = activeDial && now - activeDial.startedAt <= ACTIVE_DIAL_TTL_MS ? activeDial : null;
        if (validDial) {
          pushFallback(`${validDial.protocol}/${reqBare}`);
          pushFallback(reqBare);
          pushFallback(reqId);
        } else if (/^(?:SIP|PJSIP|H323|OOH323)\//i.test(reqId)) {
          pushFallback(reqId);
          pushFallback(reqBare);
        } else if (/^(?:\d{1,3}\.){3}\d{1,3}(?::\d+)?$/.test(reqBare) || reqBare.includes('@') || reqBare.includes('.')) {
          pushFallback(`H323/${reqBare}`);
          pushFallback(`SIP/${reqBare}`);
          pushFallback(reqBare);
        } else {
          pushFallback(reqId);
        }
      }
    }
    return { live, fallback };
  }

  async resolveDisconnectTargets(
    mcuId: string,
    confId: string,
    adapter: VinteoAdapter,
    rawIds: string[]
  ): Promise<string[]> {
    const plan = await this.resolveDisconnectPlan(mcuId, confId, adapter, rawIds);
    return [...plan.live, ...plan.fallback];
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
      const dismissedHands = this.dismissedFloorRequests.get(key);
      const effectiveItems = parts.items.map((p: any) => {
        let next = p;
        const pid = String(p.id);
        if (next.online) {
          const dc = this.getActiveDisconnect(mcuId, confId, pid, {
            exactOnly: isEphemeralBrowserParticipant(next),
          });
          if (dc) {
            if (!dc.autoKilled.has(pid)) {
              dc.autoKilled.add(pid);
              void m.adapter.disconnect(confId, [pid]).catch(() => {});
              this.scheduleRefresh(mcuId, confId, 600);
            }
            next = { ...next, online: false, speaking: false };
          }
        }
        if (dismissedHands) {
          if (!next.online || !next.requestingFloor) {
            dismissedHands.delete(pid);
          } else {
            const handEntry = dismissedHands.get(pid);
            if (handEntry) {
              const curTs = typeof next.requestWordTs === 'number' ? next.requestWordTs : null;
              if (curTs != null && handEntry.ts != null && curTs > handEntry.ts) {
                dismissedHands.delete(pid);
              } else {
                next = { ...next, requestingFloor: false };
              }
            }
          }
        }
        return next;
      });
      if (dismissedHands && dismissedHands.size === 0) {
        this.dismissedFloorRequests.delete(key);
      }
      const dismissed = this.dismissedParticipants.get(key);
      if (dismissed) {
        const presentOnline = new Set<string>();
        const presentAll = new Set<string>();
        for (const p of effectiveItems) {
          const pid = String(p.id);
          const isBrowser = isEphemeralBrowserParticipant(p);
          const canon = !isBrowser ? canonicalCallTargetId(pid) : '';
          presentAll.add(pid);
          if (canon) presentAll.add(canon);
          if (p.online) {
            presentOnline.add(pid);
            if (canon) presentOnline.add(canon);
          }
        }
        for (const id of [...dismissed]) {
          if (!presentAll.has(id) || presentOnline.has(id)) dismissed.delete(id);
        }
        if (dismissed.size === 0) this.dismissedParticipants.delete(key);
      }

      // Snapshot every online non-browser endpoint so if Vinteo removes it after disconnect/hangup,
      // it stays in the table as offline (Chưa kết nối) for Redial or explicit Delete.
      for (const p of effectiveItems) {
        if (p.online && !isEphemeralBrowserParticipant(p)) {
          this.retainParticipant(mcuId, confId, {
            id: String(p.id),
            name: p.name,
            protocol: p.protocol,
          });
        }
      }

      const visibleParticipants = effectiveItems
        .filter((p: any) => {
          if (p.online) return true;
          if (isEphemeralBrowserParticipant(p)) return false;
          const pid = String(p.id);
          const canon = canonicalCallTargetId(pid);
          if (dismissed?.has(pid) || (canon && dismissed?.has(canon))) return false;
          return true;
        })
        .map(strip);

      // Merge retained endpoints that Vinteo dropped (e.g. failed/cancelled fast_call or disconnected external IP)
      const retainedMap = this.retainedParticipants.get(key);
      if (retainedMap && retainedMap.size > 0) {
        const presentCanon = new Set<string>();
        for (const p of visibleParticipants) {
          if (isEphemeralBrowserParticipant(p)) continue;
          const pid = String(p.id);
          presentCanon.add(pid);
          const cId = canonicalCallTargetId(pid);
          if (cId) presentCanon.add(cId);
        }
        for (const [canon, entry] of retainedMap) {
          if (presentCanon.has(entry.id) || presentCanon.has(canon)) continue;
          if (dismissed?.has(entry.id) || dismissed?.has(canon)) continue;
          visibleParticipants.push({
            id: entry.id,
            name: entry.name || stripProtoPrefix(entry.id),
            online: false,
            protocol: entry.protocol,
            role: 'participant',
            isLecturer: false,
            isModerator: false,
            speaking: false,
            requestingFloor: false,
            media: { mic: false, camera: false, audioOut: false, videoOut: false, micBlocked: false },
          } as any);
        }
      }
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
