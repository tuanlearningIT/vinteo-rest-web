// OpsBackendProvider: Split Contexts + 60ms coalesced useSyncExternalStore + SSE + 401 auto-logout
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { openEvents, opsApi } from '@/services';
import {
  DEFAULT_BRANDING,
  type AlertItem,
  type AuthUser,
  type BrandingConfig,
  type ConferenceDetail,
  type ConferenceGroupNode,
  type ConferenceLayout,
  type ConferenceSummary,
  type DirectoryEntry,
  type McuInfo,
  type Permission,
  type SharedAddressbook,
  type TemplateItem,
  type VinteoLicenseBucket,
  type VinteoLicenseSummary,
} from '@/types/vinteo';
import { getErrorMessage } from '@/utils/formatters';
import { i18n, translateLicenseBucket } from '@/i18n';
import { applyParticipantsDelta, mergeParticipantsWithStructuralSharing } from '@/utils/participantList';
import {
  OpsAlertsContext,
  OpsAuthContext,
  OpsDirectoryContext,
  OpsInfraContext,
  OpsRoomStoreContext,
  type OpsRoomStore,
  type RoomStoreSnapshot,
} from './opsRoomSelectors';

const LICENSE_BUCKET_META: Array<{ key: VinteoLicenseBucket['key']; label: string }> = [
  { key: 'fullHd', label: 'FullHD' },
  { key: 'hd', label: 'HD' },
  { key: 'sd', label: 'SD' },
  { key: 'webRtc720', label: 'WebRTC' },
  { key: 'spectator', label: 'Spectator' },
];

function parseVinteoLicenses(
  raw: Record<string, unknown> | null,
  onlineParticipants: number
): VinteoLicenseSummary | null {
  if (!raw || typeof raw !== 'object') return null;
  const buckets: VinteoLicenseBucket[] = [];
  for (const meta of LICENSE_BUCKET_META) {
    const val = raw[meta.key];
    if (val && typeof val === 'object') {
      const rec = val as { used?: unknown; total?: unknown };
      const used = Number(rec.used ?? 0);
      const total = Number(rec.total ?? 0);
      if (Number.isFinite(used) && Number.isFinite(total)) {
        buckets.push({ key: meta.key, label: translateLicenseBucket(meta.key, meta.label), used, total });
      }
    }
  }
  const totalUsed = buckets.reduce((s, b) => s + b.used, 0);
  const totalLimit = buckets.reduce((s, b) => s + b.total, 0);
  return {
    type: String(raw.type || 'static'),
    buckets,
    totalUsed,
    totalLimit,
    onlineParticipants,
    updatedAt: Date.now(),
  };
}

function shallowEqualNullableArr(
  a: readonly (string | null | undefined)[] | null | undefined,
  b: readonly (string | null | undefined)[] | null | undefined
): boolean {
  if (a === b) return true;
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function shallowEqualLayout(a: ConferenceLayout | null | undefined, b: ConferenceLayout | null | undefined): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.mosaic === b.mosaic &&
    shallowEqualNullableArr(a.cells, b.cells) &&
    shallowEqualNullableArr(a.positions, b.positions) &&
    shallowEqualNullableArr(a.onScreen, b.onScreen)
  );
}

function shallowEqualConfSummary(a: ConferenceSummary | undefined, b: ConferenceSummary | undefined): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  const aKeys = Object.keys(a) as Array<keyof ConferenceSummary>;
  const bKeys = Object.keys(b) as Array<keyof ConferenceSummary>;
  if (aKeys.length !== bKeys.length) return false;
  for (const k of aKeys) {
    if (k === 'imageOverlay') {
      const ia = a.imageOverlay;
      const ib = b.imageOverlay;
      if (ia !== ib) {
        if (!ia || !ib) return false;
        if (
          ia.enabled !== ib.enabled ||
          ia.text !== ib.text ||
          ia.position !== ib.position ||
          ia.bgColor !== ib.bgColor ||
          ia.textColor !== ib.textColor
        ) {
          return false;
        }
      }
    } else if (a[k] !== b[k]) {
      return false;
    }
  }
  return true;
}

export function OpsBackendProvider({ children }: { children: ReactNode }) {
  // 1. Auth & Branding
  const [booting, setBooting] = useState(true);
  const [user, setUser] = useState<AuthUser | null>(null);
  const userRef = useRef<AuthUser | null>(null);
  const [branding, setBranding] = useState<BrandingConfig>({ ...DEFAULT_BRANDING });

  // 2. Infra
  const [mcus, setMcus] = useState<McuInfo[]>([]);
  const [selectedMcu, setSelectedMcu] = useState('');
  const selectedMcuRef = useRef('');
  const didAutoSelectMcuRef = useRef(false);
  const mcuReqSeqRef = useRef(0);
  const licReqSeqRef = useRef(0);
  const detailReqSeqRef = useRef<Record<string, number>>({});
  const lastSeqByKeyRef = useRef<Record<string, number>>({});
  const optimisticGuardUntilRef = useRef<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const [portUsed, setPortUsed] = useState(0);
  const [portTotal, setPortTotal] = useState(0);
  const [licenseSummary, setLicenseSummary] = useState<VinteoLicenseSummary | null>(null);
  const lastOnlineSumRef = useRef<number>(-1);

  // 3. Alerts & SSE
  const [online, setOnline] = useState(true);
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [unreadAlerts, setUnreadAlerts] = useState(0);

  // 4. Directory, Groups, Shared Addressbook, Templates
  const [directory, setDirectory] = useState<DirectoryEntry[]>([]);
  const [groups, setGroups] = useState<ConferenceGroupNode[]>([]);
  const [sharedAb, setSharedAb] = useState<SharedAddressbook>({ groups: [], entries: [] });
  const [templates, setTemplates] = useState<TemplateItem[]>([]);

  // 5. External Room Store with 60ms coalescing
  const [watchKey, setWatchKey] = useState<string | null>(null);
  const roomSnapRef = useRef<RoomStoreSnapshot>({ confsByMcu: {}, detailByKey: {} });
  const listenersRef = useRef<Set<() => void>>(new Set());
  const emitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const refreshTimersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  const flushEmit = useCallback(() => {
    if (emitTimerRef.current) {
      clearTimeout(emitTimerRef.current);
      emitTimerRef.current = null;
    }
    for (const fn of listenersRef.current) fn();
  }, []);

  const scheduleEmit = useCallback(() => {
    if (emitTimerRef.current) return;
    emitTimerRef.current = setTimeout(flushEmit, 100);
  }, [flushEmit]);

  const setConfsForMcu = useCallback(
    (mcuId: string, items: ConferenceSummary[], immediate = false) => {
      roomSnapRef.current = {
        ...roomSnapRef.current,
        confsByMcu: { ...roomSnapRef.current.confsByMcu, [mcuId]: items },
      };
      if (immediate) flushEmit();
      else scheduleEmit();
    },
    [flushEmit, scheduleEmit]
  );

  const setDetailForKey = useCallback(
    (key: string, detail: ConferenceDetail | null, immediate = false) => {
      roomSnapRef.current = {
        ...roomSnapRef.current,
        detailByKey: { ...roomSnapRef.current.detailByKey, [key]: detail },
      };
      if (immediate) flushEmit();
      else scheduleEmit();
    },
    [flushEmit, scheduleEmit]
  );

  useEffect(() => {
    const timers = refreshTimersRef.current;
    return () => {
      if (emitTimerRef.current) clearTimeout(emitTimerRef.current);
      for (const t of Object.values(timers)) clearTimeout(t);
    };
  }, []);

  const say = useCallback((text: string, level: 'info' | 'warn' | 'error' = 'info') => {
    setAlerts((cur) => [{ id: `${Date.now()}_${Math.random()}`, ts: Date.now(), level, text }, ...cur].slice(0, 80));
    if (level === 'error' || level === 'warn') setUnreadAlerts((n) => n + 1);
  }, []);

  const run = useCallback(
    async <T,>(label: string, fn: () => Promise<T>): Promise<T | null> => {
      try {
        return await fn();
      } catch (err) {
        say(`${label}: ${getErrorMessage(err)}`, 'error');
        return null;
      }
    },
    [say]
  );

  const hasPerm = useCallback(
    (perm: Permission) => {
      if (!user) return false;
      return user.perms.includes(perm);
    },
    [user]
  );

  // Keep refs synced for async guards & SSE without triggering reconnects
  useEffect(() => {
    userRef.current = user;
  }, [user]);

  useEffect(() => {
    selectedMcuRef.current = selectedMcu;
  }, [selectedMcu]);

  // Sync branding accent & document title
  useEffect(() => {
    if (branding.accent && /^#[0-9a-fA-F]{3,8}$/.test(branding.accent)) {
      document.documentElement.style.setProperty('--brand-accent', branding.accent);
    }
    if (branding.appName) document.title = branding.appName;
  }, [branding]);

  // Parallel bootstrap: authConfig + authMe (no 2-RTT waterfall)
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [cfgRes, meRes] = await Promise.allSettled([opsApi.authConfig(), opsApi.authMe()]);
      if (cancelled) return;
      if (cfgRes.status === 'fulfilled' && cfgRes.value.branding) {
        setBranding((prev) => ({ ...prev, ...cfgRes.value.branding }));
      } else if (cfgRes.status === 'rejected') {
        setOnline(false);
      }
      if (meRes.status === 'fulfilled' && meRes.value.authenticated && meRes.value.user) {
        setUser(meRes.value.user);
      }
      setBooting(false);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const clearSessionState = useCallback(() => {
    setUser(null);
    userRef.current = null;
    setMcus([]);
    setSelectedMcu('');
    selectedMcuRef.current = '';
    didAutoSelectMcuRef.current = false;
    setDirectory([]);
    setGroups([]);
    setSharedAb({ groups: [], entries: [] });
    setTemplates([]);
    setLicenseSummary(null);
    setPortTotal(0);
    setPortUsed(0);
    lastOnlineSumRef.current = -1;
    setWatchKey(null);
    for (const t of Object.values(refreshTimersRef.current)) clearTimeout(t);
    refreshTimersRef.current = {};
    optimisticGuardUntilRef.current = {};
    lastSeqByKeyRef.current = {};
    roomSnapRef.current = { confsByMcu: {}, detailByKey: {} };
    flushEmit();
  }, [flushEmit]);

  // Global 401 session-expiry listener (deduplicated across parallel 401s)
  useEffect(() => {
    const onUnauthorized = () => {
      if (!userRef.current) return;
      clearSessionState();
      setAlerts([]);
      setUnreadAlerts(0);
      say(i18n.t('backend.sessionExpired'), 'warn');
    };
    window.addEventListener('ops:unauthorized', onUnauthorized);
    return () => window.removeEventListener('ops:unauthorized', onUnauthorized);
  }, [clearSessionState, say]);

  const login = useCallback(async (username: string, password: string) => {
    const res = await opsApi.login(username, password);
    if (res.user) {
      userRef.current = res.user;
      setUser(res.user);
    }
  }, []);

  const logout = useCallback(async () => {
    await opsApi.logout().catch(() => {});
    clearSessionState();
    setAlerts([]);
    setUnreadAlerts(0);
  }, [clearSessionState]);

  const canConsole = !!user && user.perms.includes('console');

  const refreshAll = useCallback(async () => {
    if (!user) return;
    setBusy(true);
    try {
      const mcuList = await opsApi.mcus().catch(() => [] as McuInfo[]);
      setMcus(mcuList);
      if (!didAutoSelectMcuRef.current && mcuList[0]?.id) {
        didAutoSelectMcuRef.current = true;
        setSelectedMcu(mcuList[0].id);
      }

      if (canConsole) {
        const [abData, tplList, grpTree] = await Promise.all([
          opsApi.addressbook().catch(() => ({ groups: [], entries: [] })),
          opsApi.templates().catch(() => [] as TemplateItem[]),
          opsApi.groups().catch(() => [] as ConferenceGroupNode[]),
        ]);
        setSharedAb(abData);
        setTemplates(tplList);
        setGroups(grpTree);
      }
    } finally {
      setBusy(false);
    }
  }, [user, canConsole]);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) void refreshAll();
    });
    return () => {
      cancelled = true;
    };
  }, [user, refreshAll]);

  const refreshLicenses = useCallback(
    async (mcuId: string, onlineOverride?: number) => {
      if (!canConsole || !mcuId) return;
      const seq = ++licReqSeqRef.current;
      const lic = await opsApi.licenses(mcuId).catch(() => null);
      if (seq !== licReqSeqRef.current || selectedMcuRef.current !== mcuId) return;
      const currentConfs = roomSnapRef.current.confsByMcu[mcuId] || [];
      const onlineCount =
        onlineOverride !== undefined
          ? onlineOverride
          : currentConfs.reduce((s, c) => s + (c.onlineCount || 0), 0);
      const parsed = parseVinteoLicenses(lic, onlineCount);
      if (parsed) {
        setLicenseSummary(parsed);
        setPortTotal(parsed.totalLimit);
        setPortUsed(parsed.totalUsed);
      }
    },
    [canConsole]
  );

  const refreshMcuData = useCallback(
    async (force = false) => {
      if (!canConsole || !selectedMcu) return;
      const targetMcu = selectedMcu;
      const seq = ++mcuReqSeqRef.current;
      setBusy(true);
      try {
        const [confList, dirList, lic] = await Promise.all([
          opsApi.conferences(targetMcu, force).catch(() => null),
          opsApi.directory(targetMcu, force).catch(() => null),
          opsApi.licenses(targetMcu).catch(() => null),
        ]);
        if (seq !== mcuReqSeqRef.current || selectedMcuRef.current !== targetMcu) return;
        if (confList !== null) setConfsForMcu(targetMcu, confList, true);
        if (dirList !== null) setDirectory(dirList);
        const effectiveConfs = confList ?? roomSnapRef.current.confsByMcu[targetMcu] ?? [];
        const onlineCount = effectiveConfs.reduce((s, c) => s + (c.onlineCount || 0), 0);
        lastOnlineSumRef.current = onlineCount;
        const parsed = parseVinteoLicenses(lic, onlineCount);
        if (parsed) {
          setLicenseSummary(parsed);
          setPortTotal(parsed.totalLimit);
          setPortUsed(parsed.totalUsed);
        } else if (lic !== null) {
          setLicenseSummary(null);
          setPortTotal(0);
          setPortUsed(onlineCount);
        }
      } finally {
        if (seq === mcuReqSeqRef.current) setBusy(false);
      }
    },
    [canConsole, selectedMcu, setConfsForMcu]
  );

  useEffect(() => {
    if (!canConsole || !selectedMcu) return;
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) void refreshMcuData(false);
    });
    const timer = setInterval(() => {
      if (!cancelled) void refreshLicenses(selectedMcu);
    }, 15_000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [canConsole, selectedMcu, refreshMcuData, refreshLicenses]);

  const refreshDetail = useCallback(
    async (mcuId: string, confId: string) => {
      if (!canConsole || !mcuId || !confId) return;
      const key = `${mcuId}:${confId}`;
      const pending = refreshTimersRef.current[key];
      if (pending) {
        clearTimeout(pending);
        delete refreshTimersRef.current[key];
      }
      const seq = (detailReqSeqRef.current[key] || 0) + 1;
      detailReqSeqRef.current[key] = seq;
      try {
        const data = await opsApi.conference(mcuId, confId);
        if (!userRef.current || detailReqSeqRef.current[key] !== seq) return;
        optimisticGuardUntilRef.current[key] = 0;
        delete lastSeqByKeyRef.current[key];
        const prevDetail = roomSnapRef.current.detailByKey[key];
        const mergedParts = mergeParticipantsWithStructuralSharing(prevDetail?.participants, data.participants || []);
        setDetailForKey(key, { ...data, participants: mergedParts }, true);
      } catch {
        /* surfaced via SSE or explicit action */
      }
    },
    [canConsole, setDetailForKey]
  );

  const refreshGroups = useCallback(async () => {
    if (!canConsole) return;
    const tree = await opsApi.groups().catch(() => null);
    if (tree) setGroups(tree);
  }, [canConsole]);

  const refreshDirectory = useCallback(
    async (force = true) => {
      if (!canConsole || !selectedMcu) return;
      const list = await opsApi.directory(selectedMcu, force).catch(() => null);
      if (list) setDirectory(list);
    },
    [canConsole, selectedMcu]
  );

  const refreshAddressbook = useCallback(async () => {
    if (!canConsole) return;
    const abData = await opsApi.addressbook().catch(() => null);
    if (abData) setSharedAb(abData);
  }, [canConsole]);

  // Live SSE Subscription (only for console-permitted roles; resyncs on reconnect & detects expired sessions)
  useEffect(() => {
    if (!canConsole) return;
    let wasDisconnected = false;
    let authCheckTimer: ReturnType<typeof setTimeout> | null = null;
    const clearAuthCheck = () => {
      if (authCheckTimer) {
        clearTimeout(authCheckTimer);
        authCheckTimer = null;
      }
    };
    const stop = openEvents(watchKey, {
      online: (ok) => {
        setOnline(ok);
        if (ok) {
          clearAuthCheck();
          if (wasDisconnected) {
            wasDisconnected = false;
            void refreshMcuData(false);
            if (watchKey) {
              const [m, c] = watchKey.split(':');
              if (m && c) void refreshDetail(m, c);
            }
          }
        } else {
          wasDisconnected = true;
          if (!authCheckTimer) {
            authCheckTimer = setTimeout(() => {
              authCheckTimer = null;
              void opsApi
                .authMe()
                .then((res) => {
                  if (!res?.authenticated) clearSessionState();
                })
                .catch(() => {});
            }, 3000);
          }
        }
      },
      conferences: (msg) => {
        if (msg?.mcu && Array.isArray(msg.items)) {
          const prevItems = roomSnapRef.current.confsByMcu[msg.mcu];
          const confsUnchanged =
            prevItems &&
            prevItems.length === msg.items.length &&
            prevItems.every(
              (c, i) =>
                c.id === msg.items[i].id &&
                c.active === msg.items[i].active &&
                c.onlineCount === msg.items[i].onlineCount &&
                c.locked === msg.items[i].locked &&
                c.name === msg.items[i].name &&
                c.layout === msg.items[i].layout &&
                c.pin === msg.items[i].pin
            );
          if (!confsUnchanged) {
            setConfsForMcu(msg.mcu, msg.items);
          }
          if (msg.mcu === selectedMcuRef.current) {
            const onlineSum = msg.items.reduce((s, c) => s + (c.onlineCount || 0), 0);
            setLicenseSummary((prev) =>
              prev && prev.onlineParticipants !== onlineSum ? { ...prev, onlineParticipants: onlineSum } : prev
            );
            if (onlineSum !== lastOnlineSumRef.current) {
              lastOnlineSumRef.current = onlineSum;
              void refreshLicenses(msg.mcu, onlineSum);
            }
          }
        }
      },
      conference: (msg) => {
        if (!msg?.mcu || !msg?.conf) return;
        const key = `${msg.mcu}:${msg.conf}`;
        if (typeof msg.seq === 'number') lastSeqByKeyRef.current[key] = msg.seq;
        if (Date.now() < (optimisticGuardUntilRef.current[key] ?? 0)) return;
        const prevDetail = roomSnapRef.current.detailByKey[key];
        const incomingParts = Array.isArray(msg.participants)
          ? msg.participants
          : Array.isArray(msg.detail?.participants)
            ? msg.detail.participants
            : prevDetail?.participants ?? [];
        const mergedParts = mergeParticipantsWithStructuralSharing(prevDetail?.participants, incomingParts);
        const nextLayout = msg.layout ?? msg.detail?.layout ?? prevDetail?.layout ?? { mosaic: 'auto', cells: [], onScreen: [] };
        const nextConf = msg.conference ?? msg.detail?.conference ?? prevDetail?.conference;
        if (
          prevDetail &&
          mergedParts === prevDetail.participants &&
          shallowEqualLayout(nextLayout, prevDetail.layout) &&
          shallowEqualConfSummary(nextConf, prevDetail.conference)
        ) {
          return;
        }
        const nextDetail: ConferenceDetail = {
          ...(prevDetail ?? {}),
          ...(msg.detail ?? {}),
          conference: nextConf,
          participants: mergedParts,
          layout: nextLayout,
        };
        setDetailForKey(key, nextDetail);
      },
      conferenceDelta: (msg) => {
        if (!msg?.mcu || !msg?.conf) return;
        const key = `${msg.mcu}:${msg.conf}`;
        if (Date.now() < (optimisticGuardUntilRef.current[key] ?? 0)) return;
        const prevDetail = roomSnapRef.current.detailByKey[key];
        const lastSeq = lastSeqByKeyRef.current[key];
        if (!prevDetail || (typeof lastSeq === 'number' && msg.seq !== lastSeq + 1)) {
          if (typeof lastSeq === 'number' && msg.seq <= lastSeq) return;
          void refreshDetail(msg.mcu, msg.conf);
          return;
        }
        lastSeqByKeyRef.current[key] = msg.seq;
        const prevParts = prevDetail.participants ?? [];
        const nextParts = applyParticipantsDelta(prevParts, msg);
        const nextLayout = msg.layout !== undefined ? msg.layout : prevDetail.layout;
        const nextConf = msg.conference !== undefined ? msg.conference : prevDetail.conference;
        if (
          nextParts === prevParts &&
          shallowEqualLayout(nextLayout, prevDetail.layout) &&
          shallowEqualConfSummary(nextConf, prevDetail.conference)
        ) {
          return;
        }
        setDetailForKey(key, {
          ...prevDetail,
          conference: nextConf,
          participants: nextParts,
          layout: nextLayout,
        });
      },
      mcuStatus: (msg) => {
        if (msg?.mcu) {
          setMcus((cur) => {
            const idx = cur.findIndex((m) => m.id === msg.mcu);
            if (idx < 0) return cur;
            const prev = cur[idx].status;
            if (prev?.ok === msg.status?.ok && prev?.error === msg.status?.error) return cur;
            const next = cur.slice();
            next[idx] = { ...cur[idx], status: msg.status };
            return next;
          });
        }
      },
      groups: (tree) => {
        if (Array.isArray(tree)) setGroups(tree);
      },
      mcuError: (msg) => {
        const text = msg?.message || msg?.error;
        if (text) say(`[${msg.mcu}] ${text}`, 'error');
      },
    });
    return () => {
      clearAuthCheck();
      stop();
    };
  }, [canConsole, watchKey, say, setConfsForMcu, setDetailForKey, refreshLicenses, refreshMcuData, refreshDetail, clearSessionState]);

  const scheduleRefreshDetail = useCallback(
    (mcuId: string, confId: string, delayMs = 2000) => {
      if (!canConsole || !mcuId || !confId) return;
      const key = `${mcuId}:${confId}`;
      const existing = refreshTimersRef.current[key];
      if (existing) clearTimeout(existing);
      refreshTimersRef.current[key] = setTimeout(() => {
        delete refreshTimersRef.current[key];
        void refreshDetail(mcuId, confId);
      }, delayMs);
    },
    [canConsole, refreshDetail]
  );

  const patchDetail = useCallback(
    (mcuId: string, confId: string, updater: (cur: ConferenceDetail) => ConferenceDetail, guardMs = 1800) => {
      if (!mcuId || !confId) return;
      const key = `${mcuId}:${confId}`;
      const cur = roomSnapRef.current.detailByKey[key];
      if (!cur) return;
      const next = updater(cur);
      if (next === cur) return;
      detailReqSeqRef.current[key] = (detailReqSeqRef.current[key] || 0) + 1;
      optimisticGuardUntilRef.current[key] = Math.max(
        optimisticGuardUntilRef.current[key] ?? 0,
        Date.now() + guardMs
      );
      setDetailForKey(key, next, true);
    },
    [setDetailForKey]
  );

  const roomStore = useMemo<OpsRoomStore>(
    () => ({
      subscribe: (listener) => {
        listenersRef.current.add(listener);
        return () => {
          listenersRef.current.delete(listener);
        };
      },
      getSnapshot: () => roomSnapRef.current,
      setWatch: (mcuId, confId) => {
        const next = mcuId && confId ? `${mcuId}:${confId}` : null;
        setWatchKey((prev) => (prev === next ? prev : next));
      },
      refreshDetail,
      scheduleRefreshDetail,
      patchDetail,
    }),
    [patchDetail, refreshDetail, scheduleRefreshDetail]
  );

  const clearMustChangePassword = useCallback(() => {
    setUser((prev) => {
      if (!prev || !prev.mustChangePassword) return prev;
      const next = { ...prev, mustChangePassword: false };
      userRef.current = next;
      return next;
    });
  }, []);

  const authValue = useMemo(
    () => ({
      booting,
      user,
      hasPerm,
      branding,
      setBrandingLocal: setBranding,
      login,
      logout,
      clearMustChangePassword,
    }),
    [booting, user, hasPerm, branding, login, logout, clearMustChangePassword]
  );

  const activeMcu = useMemo(() => mcus.find((m) => m.id === selectedMcu) ?? null, [mcus, selectedMcu]);

  const infraValue = useMemo(
    () => ({
      mcus,
      selectedMcu,
      setSelectedMcu,
      activeMcu,
      busy,
      portUsed,
      portTotal,
      licenseSummary,
      refreshAll,
      refreshMcuData,
    }),
    [mcus, selectedMcu, activeMcu, busy, portUsed, portTotal, licenseSummary, refreshAll, refreshMcuData]
  );

  const markAlertsRead = useCallback(() => setUnreadAlerts(0), []);
  const clearAlerts = useCallback(() => {
    setAlerts([]);
    setUnreadAlerts(0);
  }, []);

  const alertsValue = useMemo(
    () => ({
      online,
      alerts,
      unreadAlerts,
      say,
      run,
      markAlertsRead,
      clearAlerts,
    }),
    [online, alerts, unreadAlerts, say, run, markAlertsRead, clearAlerts]
  );

  const dirValue = useMemo(
    () => ({
      directory,
      groups,
      sharedAb,
      templates,
      refreshGroups,
      refreshDirectory,
      refreshAddressbook,
    }),
    [directory, groups, sharedAb, templates, refreshGroups, refreshDirectory, refreshAddressbook]
  );

  return (
    <OpsAuthContext.Provider value={authValue}>
      <OpsInfraContext.Provider value={infraValue}>
        <OpsAlertsContext.Provider value={alertsValue}>
          <OpsDirectoryContext.Provider value={dirValue}>
            <OpsRoomStoreContext.Provider value={roomStore}>{children}</OpsRoomStoreContext.Provider>
          </OpsDirectoryContext.Provider>
        </OpsAlertsContext.Provider>
      </OpsInfraContext.Provider>
    </OpsAuthContext.Provider>
  );
}
