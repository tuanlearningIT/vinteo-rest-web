import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type Dispatch,
  type DragEvent,
  type FC,
  type SetStateAction,
} from 'react';
import {
  Check,
  Hand,
  LayoutTemplate,
  List,
  Loader2,
  Lock,
  Mic,
  MicOff,
  PhoneOff,
  PhoneOutgoing,
  PinOff,
  Play,
  Rows2,
  SlidersHorizontal,
  Unlock,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { opsApi } from '@/services/opsApi';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Z_INDEX } from '@/styles/zIndex';
import { usePaneHeight } from '@/hooks';
import { BannerPanel } from '@/features/operations';
import { ParticipantGroupPanel } from '@/features/participants';
import { SlotStageView } from '@/features/stage';
import { SmartLayoutPicker } from '@/features/workspace';
import {
  MOSAICS,
  STAGE_RESIZE_BOUNDS,
  STORAGE_KEYS,
  type ConferenceDetail,
  type ConferenceGroupNode,
  type ConferenceSummary,
  type DirectoryEntry,
  type DragPayload,
  type ParticipantInfo,
  type SharedAddressbook,
  type TemplateItem,
} from '@/types/vinteo';
import { allowDrop, clearDrag, getDrag, hasGroupDragPayload, hasInviteDragPayload } from '@/utils/dnd';

const InviteDialog = lazy(() => import('@/features/operations').then((m) => ({ default: m.InviteDialog })));

export interface RoomWorkspaceActions {
  startStop: (on: boolean) => Promise<void>;
  lockConference?: (locked: boolean) => Promise<void>;
  muteGuests?: (on: boolean) => Promise<void>;
  updateMediaConfig?: (cfg: { audioChannels?: number; maxBandwidthTx?: number; maxBandwidthRx?: number }) => Promise<void>;
  mosaic: (code: string) => Promise<void>;
  place: (idx: number, source: Record<string, unknown>, label?: string) => Promise<void>;
  clear: (idx: number) => Promise<void>;
  clearAll: () => Promise<void>;
  swap: (a: number, b: number) => Promise<void>;
  participant: (action: string, ids: string[], on?: boolean) => Promise<void>;
  move: (toConf: string, ids: string[]) => Promise<void>;
  invite: (numbers: string[]) => Promise<boolean | void>;
  inviteGroup: (groupId: string, label?: string) => Promise<void>;
  dial: (addr: string, proto: string) => Promise<boolean | void>;
  message: (
    text: string,
    ids?: string[],
    style?: {
      size?: number;
      position?: number;
      speed?: number;
      repeat?: number;
      opacity?: number;
      color?: string;
      background?: string;
      clear?: boolean;
    }
  ) => Promise<boolean | void>;
  runTemplate: (tpl: TemplateItem) => Promise<void>;
}

const EMPTY_CALLING_TARGETS: Array<{ confId: string; id: string; name: string; protocol: string }> = [];
const EMPTY_CALLING_IDS: Set<string> = new Set();
const stripProtoPrefix = (s: string): string => s.replace(/^(?:SIP|H323)\//i, '');

export interface RoomWorkspaceProps {
  mcuId: string;
  confs: ConferenceSummary[];
  openTabs: string[];
  activeConfId: string;
  onSelectTab: (id: string) => void;
  onCloseTab: (id: string) => void;
  onCreateConf: () => void;
  conf: ConferenceSummary | null;
  detail: ConferenceDetail | null;
  parts: ParticipantInfo[];
  selParts: string[];
  setSelParts: Dispatch<SetStateAction<string[]>>;
  directory: DirectoryEntry[];
  groups: ConferenceGroupNode[];
  onGroupsChanged: () => Promise<void>;
  sharedAddressbook: SharedAddressbook;
  templates: TemplateItem[];
  touchMode?: boolean;
  rightOpen: boolean;
  onToggleRight: () => void;
  actions: RoomWorkspaceActions;
  run: <T>(label: string, fn: () => Promise<T>) => Promise<T | null>;
  say: (msg: string, level?: 'info' | 'warn' | 'error') => void;
}

export const RoomWorkspace: FC<RoomWorkspaceProps> = ({
  mcuId,
  confs,
  activeConfId,
  conf,
  detail,
  parts,
  selParts,
  setSelParts,
  directory,
  groups,
  sharedAddressbook,
  touchMode = false,
  rightOpen,
  actions,
  say,
}) => {
  const [workspaceMode, setWorkspaceMode] = useState<'list' | 'balanced' | 'stage'>('balanced');
  const { height: stageHeight, reset: resetStageHeight, onPointerDown: onStageResizeDown } = usePaneHeight(
    STORAGE_KEYS.stageHeight,
    STAGE_RESIZE_BOUNDS
  );
  const [modeMenuOpen, setModeMenuOpen] = useState(false);
  const modeMenuRef = useRef<HTMLDivElement | null>(null);
  const [workbenchTab, setWorkbenchTab] = useState<'participants' | 'ops'>('participants');

  useEffect(() => {
    const onOpenConfig = () => {
      setWorkspaceMode((m) => (m === 'stage' ? 'balanced' : m));
      setWorkbenchTab('ops');
    };
    window.addEventListener('ops:open-room-config', onOpenConfig);
    return () => window.removeEventListener('ops:open-room-config', onOpenConfig);
  }, []);

  useEffect(() => {
    if (!modeMenuOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (modeMenuRef.current && e.target instanceof Node && !modeMenuRef.current.contains(e.target)) {
        setModeMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setModeMenuOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      window.removeEventListener('keydown', onKey);
    };
  }, [modeMenuOpen]);
  const [confirmEndConf, setConfirmEndConf] = useState<string | null>(null);
  const confirmEnd = confirmEndConf === activeConfId;
  const setConfirmEnd = (on: boolean) => setConfirmEndConf(on ? activeConfId : null);
  const [pendingCmd, setPendingCmd] = useState<'lock' | 'muteGuests' | 'power' | 'mosaic' | 'clearAll' | null>(null);
  const runCmd = useCallback(async (kind: 'lock' | 'muteGuests' | 'power' | 'mosaic' | 'clearAll', fn?: () => Promise<void> | void) => {
    if (!fn || pendingCmd) return;
    setPendingCmd(kind);
    try {
      await fn();
    } finally {
      setPendingCmd((cur) => (cur === kind ? null : cur));
    }
  }, [pendingCmd]);
  const [dropKind, setDropKind] = useState<'endpoint' | 'group' | null>(null);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [touchPickState, setTouchPickState] = useState<{ confId: string; payload: DragPayload | null }>({ confId: '', payload: null });
  const touchPick = touchMode && touchPickState.confId === activeConfId ? touchPickState.payload : null;
  const setTouchPick = useCallback(
    (payload: DragPayload | null) => setTouchPickState({ confId: activeConfId, payload }),
    [activeConfId]
  );
  const [callingMap, setCallingMap] = useState<
    Record<string, { confId: string; id: string; name: string; protocol: string }>
  >({});

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const callingTimersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const autoClearingCellsRef = useRef<Map<string, number>>(new Map());
  const pendingSlotPinsRef = useRef<Array<{ confId: string; id: string; cellIdx: number; label?: string; expiresAt: number }>>([]);

  useEffect(() => {
    const timers = callingTimersRef.current;
    const clearMap = autoClearingCellsRef.current;
    return () => {
      for (const t of Object.values(timers)) clearTimeout(t);
      clearMap.clear();
    };
  }, []);

  const dirMap = useMemo(() => {
    const m = new Map<string, DirectoryEntry>();
    for (const d of directory) m.set(d.number, d);
    return m;
  }, [directory]);

  const abMap = useMemo(() => {
    const m = new Map<string, (typeof sharedAddressbook.entries)[number]>();
    for (const e of sharedAddressbook.entries) m.set(e.address, e);
    return m;
  }, [sharedAddressbook]);

  const markCalling = useCallback(
    (targets: Array<{ id: string; name?: string; protocol?: string }>) => {
      if (!activeConfId || targets.length === 0) return;
      const entries: Array<{ key: string; entry: { confId: string; id: string; name: string; protocol: string } }> = [];
      for (const t of targets) {
        const id = String(t.id).trim();
        if (!id) continue;
        const key = `${activeConfId}:${id}`;
        const dirHit = dirMap.get(id);
        const abHit = abMap.get(id);
        entries.push({
          key,
          entry: {
            confId: activeConfId,
            id,
            name: t.name || dirHit?.name || abHit?.name || id,
            protocol: t.protocol || dirHit?.protocol || abHit?.protocol || 'SIP',
          },
        });
      }
      if (entries.length === 0) return;

      setCallingMap((prev) => {
        const next = { ...prev };
        for (const { key, entry } of entries) next[key] = entry;
        return next;
      });

      for (const { key } of entries) {
        if (callingTimersRef.current[key]) clearTimeout(callingTimersRef.current[key]);
        callingTimersRef.current[key] = setTimeout(() => {
          delete callingTimersRef.current[key];
          setCallingMap((cur) => {
            if (!(key in cur)) return cur;
            const copy = { ...cur };
            delete copy[key];
            return copy;
          });
        }, 22_000);
      }
    },
    [activeConfId, dirMap, abMap]
  );

  const activeCallingTargets = useMemo(() => {
    const vals = Object.values(callingMap);
    if (vals.length === 0) return EMPTY_CALLING_TARGETS;
    const onlineSet = new Set<string>();
    for (const p of parts) {
      if (!p.online) continue;
      const pid = String(p.id);
      onlineSet.add(pid);
      onlineSet.add(stripProtoPrefix(pid));
    }
    const filtered = vals.filter(
      (entry) =>
        entry.confId === activeConfId &&
        !onlineSet.has(entry.id) &&
        !onlineSet.has(stripProtoPrefix(entry.id))
    );
    return filtered.length > 0 ? filtered : EMPTY_CALLING_TARGETS;
  }, [callingMap, activeConfId, parts]);

  const activeCallingIds = useMemo(() => {
    if (activeCallingTargets.length === 0) return EMPTY_CALLING_IDS;
    const s = new Set<string>();
    for (const t of activeCallingTargets) {
      s.add(t.id);
      s.add(stripProtoPrefix(t.id));
    }
    return s;
  }, [activeCallingTargets]);

  const cancelCalling = useCallback(
    (rawId: string) => {
      if (!activeConfId) return;
      const id = String(rawId).trim();
      if (!id) return;
      const bareId = stripProtoPrefix(id);
      const keysToRemove = new Set<string>([`${activeConfId}:${id}`, `${activeConfId}:${bareId}`]);
      for (const k of Object.keys(callingTimersRef.current)) {
        if (k.startsWith(`${activeConfId}:`)) {
          const kId = k.slice(activeConfId.length + 1);
          if (kId === id || stripProtoPrefix(kId) === bareId) keysToRemove.add(k);
        }
      }
      for (const k of keysToRemove) {
        if (callingTimersRef.current[k]) {
          clearTimeout(callingTimersRef.current[k]);
          delete callingTimersRef.current[k];
        }
      }
      setCallingMap((cur) => {
        let changed = false;
        const copy = { ...cur };
        for (const k of Object.keys(copy)) {
          if (keysToRemove.has(k) || (k.startsWith(`${activeConfId}:`) && stripProtoPrefix(k.slice(activeConfId.length + 1)) === bareId)) {
            delete copy[k];
            changed = true;
          }
        }
        return changed ? copy : cur;
      });
      pendingSlotPinsRef.current = pendingSlotPinsRef.current.filter(
        (item) => !(item.confId === activeConfId && (item.id === id || stripProtoPrefix(item.id) === bareId))
      );
      const matched = parts.find((p) => String(p.id) === id || stripProtoPrefix(String(p.id)) === bareId);
      const disconnectId = matched ? String(matched.id) : id;
      if (mcuId) {
        void opsApi.action(mcuId, activeConfId, 'disconnect', [disconnectId], false).catch(() => { });
        const pinnedCells = detail?.layout?.cells || [];
        const indicesToClear: number[] = [];
        pinnedCells.forEach((cellPid, idx) => {
          if (!cellPid) return;
          const s = String(cellPid);
          if (s === id || s === disconnectId || stripProtoPrefix(s) === bareId) {
            indicesToClear.push(idx);
          }
        });
        if (indicesToClear.length > 0) {
          void (async () => {
            for (const idx of indicesToClear) {
              await opsApi.clear(mcuId, activeConfId, idx).catch(() => { });
            }
          })();
        }
      }
    },
    [activeConfId, detail?.layout?.cells, mcuId, parts]
  );

  useEffect(() => {
    if (!activeConfId || !conf?.active) return;
    const pending = pendingSlotPinsRef.current;
    if (pending.length === 0) return;
    const now = Date.now();
    const onlineParts = parts.filter((p) => p.online);
    const remaining: typeof pending = [];
    const matched: Array<{ cellIdx: number; pid: string; label?: string }> = [];

    for (const item of pending) {
      if (item.expiresAt <= now) continue;
      if (item.confId !== activeConfId) {
        remaining.push(item);
        continue;
      }
      const bareItem = stripProtoPrefix(item.id);
      const found = onlineParts.find(
        (p) => String(p.id) === item.id || stripProtoPrefix(String(p.id)) === bareItem
      );
      if (found) {
        matched.push({ cellIdx: item.cellIdx, pid: String(found.id), label: item.label || found.name });
      } else {
        remaining.push(item);
      }
    }
    pendingSlotPinsRef.current = remaining;
    if (matched.length === 0) return;
    let cancelled = false;
    void (async () => {
      for (const m of matched) {
        if (cancelled) break;
        await actions.place(m.cellIdx, { kind: 'participant', id: m.pid }, m.label);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [actions, activeConfId, conf?.active, parts]);

  useEffect(() => {
    if (!mcuId || !activeConfId || !conf?.active) return;
    if (detail?.id && String(detail.id) !== String(activeConfId)) return;
    const pinnedCells = detail?.layout?.cells || [];
    if (!pinnedCells.length) return;
    const now = Date.now();
    for (const [k, ts] of autoClearingCellsRef.current) {
      if (now - ts > 30_000) autoClearingCellsRef.current.delete(k);
    }
    const byId = new Map<string, ParticipantInfo>();
    for (const p of parts) {
      const id = String(p.id);
      const bare = stripProtoPrefix(id);
      if (!byId.has(id) || p.online) byId.set(id, p);
      if (!byId.has(bare) || p.online) byId.set(bare, p);
    }

    const toClear: number[] = [];
    for (let idx = 0; idx < pinnedCells.length; idx++) {
      const rawPid = pinnedCells[idx];
      if (!rawPid) continue;
      const pid = String(rawPid);
      const barePid = stripProtoPrefix(pid);
      const p = byId.get(pid) ?? byId.get(barePid);
      if (p?.online) continue;
      if (activeCallingIds.has(pid) || activeCallingIds.has(barePid)) continue;

      const clearKey = `${mcuId}:${activeConfId}:${idx}:${pid}`;
      const lastAttempt = autoClearingCellsRef.current.get(clearKey) ?? 0;
      if (now - lastAttempt < 4000) continue;
      autoClearingCellsRef.current.set(clearKey, now);
      toClear.push(idx);
    }
    if (toClear.length === 0) return;
    let cancelled = false;
    void (async () => {
      for (const idx of toClear) {
        if (cancelled) break;
        await opsApi.clear(mcuId, activeConfId, idx).catch(() => { });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activeCallingIds, activeConfId, conf?.active, detail?.id, detail?.layout?.cells, mcuId, parts]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const hasOpenDialog = Boolean(document.querySelector('[role="dialog"]'));
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        if (hasOpenDialog) return;
        e.preventDefault();
        setWorkspaceMode((m) => (m === 'stage' ? 'balanced' : m));
        setWorkbenchTab('participants');
        requestAnimationFrame(() => searchInputRef.current?.focus());
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'i') {
        if (!hasOpenDialog && conf?.active) {
          e.preventDefault();
          setInviteOpen(true);
        }
      } else if (e.key === 'Escape') {
        setInviteOpen(false);
        setConfirmEndConf(null);
        setTouchPickState({ confId: '', payload: null });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [conf?.active]);

  const handleInviteGroup = useCallback(
    (groupId: string, label?: string) => {
      const findGroup = (nodes: ConferenceGroupNode[]): ConferenceGroupNode | null => {
        for (const n of nodes) {
          if (n.id === groupId) return n;
          if (n.children?.length) {
            const sub = findGroup(n.children);
            if (sub) return sub;
          }
        }
        return null;
      };
      const collectMembers = (node: ConferenceGroupNode, out: Array<{ id: string }> = []) => {
        for (const m of node.members || []) {
          if (!m.mcu || m.mcu === mcuId) out.push({ id: m.number });
        }
        for (const ch of node.children || []) collectMembers(ch, out);
        return out;
      };
      const gNode = findGroup(groups);
      if (gNode) markCalling(collectMembers(gNode));
      void actions.inviteGroup(groupId, label);
    },
    [groups, mcuId, markCalling, actions]
  );

  useEffect(() => {
    const clearDrop = () => setDropKind(null);
    window.addEventListener('dragend', clearDrop);
    return () => window.removeEventListener('dragend', clearDrop);
  }, []);

  useEffect(() => {
    if (!confirmEnd) return;
    const t = setTimeout(() => setConfirmEndConf(null), 6000);
    return () => clearTimeout(t);
  }, [confirmEnd]);

  const connectedCount = parts.filter((p) => p.online).length;
  const disconnectedCount = parts.length - connectedCount;
  const raisedHands = useMemo(() => parts.filter((p) => p.online && p.requestingFloor), [parts]);

  const effectiveCells = useMemo(() => {
    const pinned = detail?.layout?.cells || [];
    const onScr = detail?.layout?.onScreen || [];
    const len = Math.max(pinned.length, onScr.length);
    return Array.from({ length: len }, (_, i) => pinned[i] || onScr[i] || null);
  }, [detail?.layout?.cells, detail?.layout?.onScreen]);

  const totalSlots = useMemo(() => {
    const code = detail?.layout?.mosaic ?? '';
    return code && MOSAICS[code] && !MOSAICS[code].auto ? MOSAICS[code].cells.length : 0;
  }, [detail?.layout?.mosaic]);

  const handleQuickPlace = useCallback(
    (idx: number, pid: string, label?: string) => {
      void actions.place(idx, { kind: 'participant', id: pid }, label);
    },
    [actions]
  );

  const handleStagePlace = useCallback(
    (idx: number, src: Record<string, unknown>, lbl?: string) => {
      if (!activeConfId) return;
      const queuePendingPin = (id: string, label?: string) => {
        const now = Date.now();
        pendingSlotPinsRef.current = [
          ...pendingSlotPinsRef.current.filter(
            (item) =>
              item.expiresAt > now &&
              !(item.confId === activeConfId && (item.id === id || item.cellIdx === idx))
          ),
          { confId: activeConfId, id, cellIdx: idx, label, expiresAt: now + 30_000 },
        ];
      };

      if (src.kind === 'account' && src.number) {
        const num = String(src.number);
        const onlineMatch = parts.find((p) => p.online && String(p.id) === num);
        if (onlineMatch) {
          void actions.place(idx, { kind: 'participant', id: String(onlineMatch.id) }, lbl);
          return;
        }
        queuePendingPin(num, lbl);
        if (!activeCallingIds.has(num)) {
          markCalling([{ id: num, name: lbl }]);
          void actions.invite([num]);
        }
        say?.(`Đang gọi "${lbl || num}" — sẽ tự động ghim vào ô #${idx + 1} khi kết nối.`);
        return;
      }

      if (src.kind === 'address' && src.address) {
        const addr = String(src.address).trim();
        const proto = String(src.protocol || 'SIP');
        const onlineMatch = parts.find(
          (p) => p.online && (String(p.id) === addr || String(p.id).endsWith(`/${addr}`))
        );
        if (onlineMatch) {
          void actions.place(idx, { kind: 'participant', id: String(onlineMatch.id) }, lbl);
          return;
        }
        queuePendingPin(addr, lbl || addr);
        if (!activeCallingIds.has(addr)) {
          markCalling([{ id: addr, name: lbl || addr, protocol: proto }]);
          void actions.dial(addr, proto);
        }
        say?.(`Đang gọi "${lbl || addr}" — sẽ tự động ghim vào ô #${idx + 1} khi kết nối.`);
        return;
      }

      if (src.kind === 'participant' && src.id) {
        const pid = String(src.id);
        const existing = parts.find((p) => String(p.id) === pid);
        if (existing && !existing.online) {
          queuePendingPin(pid, lbl || existing.name || pid);
          if (!activeCallingIds.has(pid)) {
            markCalling([{ id: pid, name: lbl || existing.name || pid, protocol: existing.protocol || undefined }]);
            void actions.participant('call', [pid], true);
          }
          say?.(`Đang gọi lại "${lbl || existing.name || pid}" — sẽ tự động ghim vào ô #${idx + 1} khi kết nối.`);
          return;
        }
      }

      void actions.place(idx, src, lbl);
    },
    [actions, activeCallingIds, activeConfId, markCalling, parts, say]
  );
  const handleStageClear = useCallback((idx: number) => {
    void actions.clear(idx);
  }, [actions]);
  const handleStageSwap = useCallback((a: number, b: number) => {
    void actions.swap(a, b);
  }, [actions]);
  const handleStageMosaic = useCallback(
    (code: string) => runCmd('mosaic', () => actions.mosaic(code)),
    [actions, runCmd]
  );
  const handlePartAction = useCallback(
    async (a: string, ids: string[], on?: boolean) => {
      if (a === 'call') {
        markCalling(
          ids.map((id) => {
            const found = parts.find((p) => p.id === id);
            return { id, name: found?.name || id, protocol: found?.protocol || 'SIP' };
          })
        );
      }
      await actions.participant(a, ids, on);
    },
    [actions, markCalling, parts]
  );
  const handlePartMove = useCallback((to: string, ids: string[]) => {
    void actions.move(to, ids);
  }, [actions]);

  const handleCenterDrop = (e: DragEvent) => {
    e.preventDefault();
    setDropKind(null);
    const d = getDrag(e);
    clearDrag();
    if (!d || !conf?.active) return;
    if (d.kind === 'account') {
      if (activeCallingIds.has(String(d.number))) return;
      markCalling([{ id: d.number, name: d.label }]);
      void actions.invite([d.number]);
    } else if (d.kind === 'address') {
      if (activeCallingIds.has(String(d.address))) return;
      markCalling([{ id: d.address, name: d.label || d.address, protocol: d.protocol || 'SIP' }]);
      void actions.dial(d.address, d.protocol || 'SIP');
    } else if (d.kind === 'group') {
      handleInviteGroup(d.id, d.label);
    } else if (d.kind === 'folder') {
      const onlineIds = new Set<string>();
      for (const p of parts) {
        if (!p.online) continue;
        const pid = String(p.id);
        onlineIds.add(pid);
        onlineIds.add(stripProtoPrefix(pid));
      }
      const accounts = d.items.filter(
        (it) =>
          it.kind === 'account' &&
          it.number &&
          !onlineIds.has(String(it.number)) &&
          !activeCallingIds.has(String(it.number))
      );
      const addresses = d.items.filter(
        (it) =>
          it.kind === 'address' &&
          it.address &&
          !onlineIds.has(String(it.address)) &&
          !onlineIds.has(stripProtoPrefix(String(it.address))) &&
          !activeCallingIds.has(String(it.address))
      );
      if (accounts.length > 0) {
        markCalling(accounts.map((a) => ({ id: String(a.number), name: a.label, protocol: a.protocol })));
        void actions.invite(accounts.map((a) => String(a.number)));
      }
      if (addresses.length > 0) {
        markCalling(addresses.map((a) => ({ id: a.address, name: a.label || a.address, protocol: a.protocol || 'SIP' })));
        for (const a of addresses) {
          void actions.dial(a.address, a.protocol || 'SIP');
        }
      }
    }
  };

  const onlineGuests = parts.filter((p) => p.online && !p.isModerator && !p.isLecturer);
  const allGuestsMuted = onlineGuests.length > 0 && onlineGuests.every((p) => p.media?.mic === false);

  return (
    <div className="cockpit-workspace">
      <div className="ops-cmd-strip" style={styles.cmdStrip}>
        <div style={{ ...styles.actionsZone, justifyContent: 'flex-end', flexWrap: 'nowrap', gap: 4 }}>
          {conf?.active && (
            <>
              <button type="button" className="ops-btn ops-btn--sm ops-btn--primary" onClick={() => setInviteOpen(true)} title="Mời điểm cầu (Ctrl+I)">
                <UserPlus size={12} /> <span className="ops-cmd-label">Mời</span>
              </button>
              <button
                type="button"
                className={`ops-btn ops-btn--sm${conf.locked ? ' ops-btn--amber' : ''}`}
                disabled={pendingCmd !== null}
                onClick={() => void runCmd('lock', () => actions.lockConference?.(!conf.locked))}
                title={conf.locked ? 'Mở khóa phòng họp' : 'Khóa phòng họp'}
              >
                {pendingCmd === 'lock' ? <Loader2 size={12} className="ops-spin" /> : conf.locked ? <Unlock size={12} /> : <Lock size={12} />}
                <span className="ops-cmd-label">{conf.locked ? 'Mở khóa' : 'Khóa'}</span>
              </button>
              <button
                type="button"
                className={`ops-btn ops-btn--sm${allGuestsMuted ? ' ops-btn--amber' : ''}`}
                disabled={pendingCmd !== null || onlineGuests.length === 0}
                onClick={() => void runCmd('muteGuests', () => actions.muteGuests?.(!allGuestsMuted))}
                title={
                  onlineGuests.length === 0
                    ? 'Không có khách đang kết nối'
                    : allGuestsMuted
                      ? 'Mở mic toàn bộ khách (trừ Chủ tọa / Giảng viên)'
                      : 'Tắt mic toàn bộ khách (trừ Chủ tọa / Giảng viên)'
                }
              >
                {pendingCmd === 'muteGuests' ? <Loader2 size={12} className="ops-spin" /> : allGuestsMuted ? <Mic size={12} /> : <MicOff size={12} />}
                <span className="ops-cmd-label">{allGuestsMuted ? 'Mở khách' : 'Tắt khách'}</span>
              </button>
            </>
          )}

          {!conf?.active ? (
            <button type="button" className="ops-btn ops-btn--sm ops-btn--success" disabled={!conf || pendingCmd !== null} onClick={() => void runCmd('power', () => actions.startStop(true))}>
              {pendingCmd === 'power' ? <Loader2 size={12} className="ops-spin" /> : <Play size={12} />} <span className="ops-cmd-label">Bật phòng</span>
            </button>
          ) : (
            <button type="button" className="ops-btn ops-btn--sm ops-btn--red-soft" disabled={pendingCmd !== null} onClick={() => setConfirmEnd(true)}>
              {pendingCmd === 'power' ? <Loader2 size={12} className="ops-spin" /> : <PhoneOff size={12} />} <span className="ops-cmd-label">Kết thúc</span>
            </button>
          )}

          <span className="ops-divider-v" />

          <div style={{ width: 92, flexShrink: 0 }}>
            <SmartLayoutPicker
              currentCode={detail?.layout?.mosaic ?? conf?.layout ?? null}
              disabled={!conf?.active || pendingCmd !== null}
              onSelect={(code) => void handleStageMosaic(code)}
              fullWidth
              size="sm"
            />
          </div>

          {conf?.active && (detail?.layout?.cells || []).some(Boolean) && (
            <button
              type="button"
              className="ops-btn ops-btn--sm"
              disabled={pendingCmd !== null}
              onClick={() => void runCmd('clearAll', () => actions.clearAll())}
              title="Bỏ ghim toàn bộ ô trên Sân khấu"
            >
              {pendingCmd === 'clearAll' ? <Loader2 size={12} className="ops-spin" /> : <PinOff size={12} />}
              <span className="ops-cmd-label">Bỏ ghim tất cả</span>
            </button>
          )}

          <span className="ops-divider-v" />

          <div ref={modeMenuRef} style={{ position: 'relative' }}>
            <button
              type="button"
              className="ops-btn ops-btn--sm"
              style={{ width: 28, padding: 0, justifyContent: 'center' }}
              aria-haspopup="menu"
              aria-expanded={modeMenuOpen}
              aria-label={`Chế độ hiển thị: ${workspaceMode === 'list' ? 'Danh sách' : workspaceMode === 'stage' ? 'Sân khấu' : 'Cân bằng'}`}
              onClick={() => setModeMenuOpen((v) => !v)}
              title={`Chế độ hiển thị: ${workspaceMode === 'list' ? 'Danh sách' : workspaceMode === 'stage' ? 'Sân khấu' : 'Cân bằng'}`}
            >
              {workspaceMode === 'list' ? (
                <List size={13} />
              ) : workspaceMode === 'stage' ? (
                <LayoutTemplate size={13} />
              ) : (
                <Rows2 size={13} />
              )}
            </button>

            {modeMenuOpen && (
              <div
                role="menu"
                className="ops-panel"
                style={{
                  position: 'absolute',
                  top: 'calc(100% + 4px)',
                  right: 0,
                  minWidth: 205,
                  padding: 4,
                  zIndex: Z_INDEX.popover,
                  boxShadow: 'var(--shadow-popover)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 2,
                }}
              >
                {(
                  [
                    { id: 'list', label: 'Danh sách', desc: 'Thu gọn sân khấu thành 1 dòng', icon: List },
                    { id: 'balanced', label: 'Cân bằng', desc: 'Sân khấu + Bảng điểm cầu', icon: Rows2 },
                    { id: 'stage', label: 'Sân khấu', desc: 'Mở rộng toàn bộ sân khấu', icon: LayoutTemplate },
                  ] as const
                ).map(({ id, label, desc, icon: Icon }) => {
                  const active = workspaceMode === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      role="menuitemradio"
                      aria-checked={active}
                      className={`ops-btn ops-btn--sm${active ? ' ops-btn--sky-soft' : ' ops-btn--ghost'}`}
                      style={{
                        border: 'none',
                        justifyContent: 'space-between',
                        height: 'auto',
                        padding: '5px 8px',
                        textAlign: 'left',
                      }}
                      onClick={() => {
                        setWorkspaceMode(id);
                        setModeMenuOpen(false);
                      }}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
                        <Icon size={13} style={{ flexShrink: 0 }} />
                        <span style={{ display: 'flex', flexDirection: 'column', lineHeight: 1.25 }}>
                          <span style={{ fontSize: 12, fontWeight: 600 }}>{label}</span>
                          <span style={{ fontSize: 10.5, fontWeight: 400, color: 'var(--text-muted)' }}>{desc}</span>
                        </span>
                      </span>
                      {active && <Check size={12} style={{ flexShrink: 0 }} />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      <div className={`cockpit-room-grid${rightOpen ? '' : ' cockpit-room-grid--solo'}`}>
        <div
          className="cockpit-center"
          style={{
            position: 'relative',
            ...(dropKind ? { outline: '2px dashed var(--accent-primary)', outlineOffset: -4 } : undefined),
          }}
          onDragEnter={(e) => {
            if (!conf?.active) return;
            if (hasInviteDragPayload(e)) {
              allowDrop(e, 'copy');
              const next = hasGroupDragPayload(e) ? 'group' : 'endpoint';
              if (dropKind !== next) setDropKind(next);
            }
          }}
          onDragOver={(e) => {
            if (!conf?.active) return;
            if (hasInviteDragPayload(e)) {
              allowDrop(e, 'copy');
              const next = hasGroupDragPayload(e) ? 'group' : 'endpoint';
              if (dropKind !== next) setDropKind(next);
            }
          }}
          onDragLeave={(e) => {
            if (e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget)) {
              return;
            }
            setDropKind(null);
          }}
          onDrop={handleCenterDrop}
        >
          {dropKind && conf?.active && (
            <div style={styles.dropBanner}>
              <PhoneOutgoing size={14} />
              <span>
                {dropKind === 'group'
                  ? `Thả nhóm vào đây để gọi mời vào phòng ${conf.name || conf.id}`
                  : workspaceMode === 'list'
                    ? `Thả điểm cầu vào đây để gọi mời vào phòng ${conf.name || conf.id}`
                    : `Thả điểm cầu vào ô trên Sân khấu để ghim, hoặc vào đây để gọi mời vào phòng ${conf.name || conf.id}`}
              </span>
            </div>
          )}

          {touchMode && touchPick && (
            <div style={styles.touchBanner}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Hand size={14} color="var(--status-warning-end)" />
                {touchPick.kind === 'cell'
                  ? `Đang giữ ô #${touchPick.index + 1} (${touchPick.label || 'Đã ghim'}) — Chạm vào ô khác trên sơ đồ để hoán đổi`
                  : `Đang chọn "${touchPick.label || 'Điểm cầu'}" — Chạm vào một ô trên sơ đồ bố cục để đặt người`}
              </span>
              <button type="button" className="ops-btn ops-btn--xs" onClick={() => setTouchPick(null)}>
                <X size={12} /> Hủy chọn
              </button>
            </div>
          )}

          {!conf ? (
            <div className="ops-panel" style={{ padding: 28, textAlign: 'center', margin: 'auto', maxWidth: 460 }}>
              <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-primary)' }}>
                Chọn phòng hội nghị từ thanh bên trái
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 6 }}>
                Hoặc bấm nút <b>+</b> ở cột Conferences để tạo một phòng hội nghị mới trên MCU Vinteo.
              </div>
            </div>
          ) : (
            <>
              {raisedHands.length > 0 && (
                <div
                  className="ops-panel"
                  style={{
                    padding: '6px 10px',
                    display: 'flex',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: 6,
                    backgroundColor: 'var(--badge-amber-bg)',
                    borderColor: 'var(--badge-amber-border)',
                  }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11.5, fontWeight: 700, color: 'var(--badge-amber-text)' }}>
                    <Hand size={13} /> Xin phát biểu ({raisedHands.length}):
                  </span>
                  {raisedHands.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      className="ops-btn ops-btn--xs ops-btn--amber"
                      title={`Cho ${p.name || p.id} phát biểu (bật mic + Giảng viên)`}
                      onClick={() => void actions.participant('giveFloor', [p.id], true)}
                    >
                      <Hand size={10} /> {p.name || p.id} · Cho phát biểu
                    </button>
                  ))}
                </div>
              )}

              {workspaceMode !== 'list' && (
                <div
                  style={
                    workspaceMode === 'stage'
                      ? { flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }
                      : workspaceMode === 'balanced' && stageHeight !== null
                        ? { height: stageHeight, flexShrink: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column' }
                        : undefined
                  }
                >
                  <SlotStageView
                    conf={conf}
                    detail={detail}
                    parts={parts}
                    expanded={workspaceMode === 'stage'}
                    stageHeight={workspaceMode === 'balanced' ? stageHeight : null}
                    touchMode={touchMode}
                    touchPick={touchPick}
                    onTouchPick={setTouchPick}
                    onPlace={handleStagePlace}
                    onClear={handleStageClear}
                    onSwap={handleStageSwap}
                    onClearAll={() => void runCmd('clearAll', () => actions.clearAll())}
                    say={say}
                  />
                </div>
              )}

              {workspaceMode === 'balanced' && (
                <div
                  role="separator"
                  aria-orientation="horizontal"
                  aria-label="Điều chỉnh chiều cao Sân khấu và Điểm cầu"
                  title="Kéo để thay đổi chiều cao Sân khấu · Nháy đúp để khôi phục mặc định"
                  className="rmx-h-resizer"
                  onDoubleClick={resetStageHeight}
                  onPointerDown={onStageResizeDown}
                >
                  <div className="rmx-h-resizer-pill" />
                </div>
              )}

              {workspaceMode !== 'stage' && (
                <section className="ops-panel" style={{ ...styles.workbench, flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
                  <div className="ops-workbench-tabs">
                    <button
                      type="button"
                      className={`ops-workbench-tab${workbenchTab === 'participants' ? ' ops-workbench-tab--active' : ''}`}
                      onClick={() => setWorkbenchTab('participants')}
                    >
                      <Users size={13} />
                      <span>Điểm cầu</span>
                      <span className="ops-badge ops-badge--sky">{connectedCount}</span>
                      {disconnectedCount > 0 && <span className="ops-badge ops-badge--red">{disconnectedCount} ngắt</span>}
                    </button>

                    <button
                      type="button"
                      className={`ops-workbench-tab${workbenchTab === 'ops' ? ' ops-workbench-tab--active' : ''}`}
                      onClick={() => setWorkbenchTab('ops')}
                    >
                      <SlidersHorizontal size={13} />
                      <span>Cấu hình phòng</span>
                    </button>
                  </div>

                  <div style={styles.workbenchBody}>
                    {workbenchTab === 'participants' ? (
                      <ParticipantGroupPanel
                        conf={conf}
                        confs={confs}
                        parts={parts}
                        callingTargets={activeCallingTargets}
                        onCancelCalling={cancelCalling}
                        cells={effectiveCells}
                        totalSlots={totalSlots}
                        selParts={selParts}
                        setSelParts={setSelParts}
                        touchMode={touchMode}
                        touchPick={touchPick}
                        onTouchPick={setTouchPick}
                        onQuickPlace={handleQuickPlace}
                        onClearCell={(idx) => void handleStageClear(idx)}
                        onAction={handlePartAction}
                        onMove={handlePartMove}
                        searchInputRef={searchInputRef}
                      />
                    ) : (
                      <BannerPanel
                        conf={conf}
                        selectedIds={selParts}
                        onSendMessage={actions.message}
                        onSaveMediaConfig={actions.updateMediaConfig}
                      />
                    )}
                  </div>
                </section>
              )}
            </>
          )}
        </div>
      </div>

      {inviteOpen && (
        <Suspense fallback={null}>
          <InviteDialog
            roomLabel={conf?.name || activeConfId}
            directory={directory}
            onInvite={async (nums) => {
              markCalling(nums.map((id) => ({ id })));
              return actions.invite(nums);
            }}
            onDial={async (addr, proto) => {
              markCalling([{ id: addr, name: addr, protocol: proto }]);
              return actions.dial(addr, proto);
            }}
            onClose={() => setInviteOpen(false)}
          />
        </Suspense>
      )}
      {confirmEnd && conf && (
        <ConfirmDialog
          title="Kết thúc cuộc họp"
          message={`Bạn có chắc chắn muốn kết thúc phòng họp "${conf.name || conf.id}"? Toàn bộ điểm cầu đang kết nối sẽ bị ngắt.`}
          confirmLabel="Kết thúc"
          danger
          onConfirm={async () => {
            setConfirmEnd(false);
            await runCmd('power', () => actions.startStop(false));
          }}
          onCancel={() => setConfirmEnd(false)}
        />
      )}
    </div>
  );
};

const styles: Record<string, CSSProperties> = {
  cmdStrip: {
    height: 'var(--cmdbar-h)',
    minHeight: 'var(--cmdbar-h)',
    backgroundColor: 'var(--surface-sub)',
    borderBottom: '1px solid var(--border-default)',
    padding: '0 8px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'safe flex-end',
    gap: 6,
    flexWrap: 'nowrap',
    flexShrink: 0,
    overflow: 'visible',
  },
  tabsZone: { display: 'flex', alignItems: 'center', gap: 3, minWidth: 0, flexWrap: 'wrap' },
  tabItem: {
    height: 26,
    padding: '0 8px',
    border: '1px solid var(--border-default)',
    display: 'inline-flex',
    alignItems: 'center',
    gap: 6,
    cursor: 'pointer',
    maxWidth: 210,
  },
  tabLabel: { fontSize: 11.5, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  tabClose: { border: 'none', background: 'transparent', color: 'var(--text-muted)', padding: 1, display: 'inline-flex', cursor: 'pointer' },
  actionsZone: { display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' },
  workbench: { flex: '1 0 auto', display: 'flex', flexDirection: 'column', minWidth: 0 },
  workbenchBody: { padding: 8, flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'auto' },
  dropBanner: {
    position: 'absolute',
    bottom: 10,
    left: '50%',
    transform: 'translateX(-50%)',
    zIndex: Z_INDEX.popover,
    pointerEvents: 'none',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    padding: '7px 14px',
    borderRadius: 0,
    backgroundColor: 'color-mix(in srgb, var(--surface-panel) 84%, transparent)',
    backdropFilter: 'blur(4px)',
    border: '1.5px dashed var(--accent-primary)',
    color: 'var(--text-accent)',
    fontSize: 12,
    fontWeight: 600,
    boxShadow: 'var(--shadow-popover)',
    whiteSpace: 'nowrap',
    maxWidth: 'calc(100% - 24px)',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
  },
  touchBanner: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    padding: '7px 10px',
    backgroundColor: 'var(--badge-amber-bg)',
    border: '1px solid var(--badge-amber-border)',
    color: 'var(--badge-amber-text)',
    fontSize: 12,
    fontWeight: 600,
    flexShrink: 0,
  },
};
