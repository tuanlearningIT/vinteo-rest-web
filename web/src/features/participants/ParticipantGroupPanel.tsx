import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type Dispatch,
  type FC,
  type RefObject,
  type SetStateAction,
} from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowRightLeft,
  AudioLines,
  ChevronDown,
  GripVertical,
  Hand,
  LayoutGrid,
  Loader2,
  Mic,
  MicOff,
  Monitor,
  MonitorOff,
  Phone,
  PhoneOff,
  Pin,
  RefreshCw,
  Search,
  Star,
  Trash2,
  Users,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { RmxModal } from '@/components/RmxModal';
import { ContextMenu, useContextMenu } from '@/components/context-menu';
import { buildParticipantMenuItems } from '@/components/context-menu/contextMenuActions';
import { StatusDot, type DotState } from '@/components/StatusDot';
import { Z_INDEX } from '@/styles/zIndex';
import type { ConferenceSummary, DragPayload, ParticipantInfo } from '@/types/vinteo';
import { setDrag } from '@/utils/dnd';
import { formatDuration } from '@/utils/formatters';
import { useSharedSecondClock } from '@/hooks/useSharedSecondClock';

const VIRTUAL_THRESHOLD = 50;
const VIRTUAL_ROW_HEIGHT = 31;
const VIRTUAL_OVERSCAN = 10;
const viCollator = new Intl.Collator('vi');
const stripProtoPrefix = (s: string): string => s.replace(/^(?:SIP|H323)\//i, '');

const fmtKbps = (v?: number | null): string => {
  if (v == null) return '—';
  return v >= 1000 ? `${(v / 1000).toFixed(1)}M` : `${v}k`;
};

const lossColor = (v?: number | null): string => {
  if (v == null) return 'var(--text-muted)';
  if (v < 1) return 'var(--text-success)';
  if (v < 5) return 'var(--badge-amber-text)';
  return 'var(--badge-red-text)';
};

const durationAnchors = new Map<string, { baseSec: number; anchorAt: number }>();
const MAX_DURATION_ANCHORS = 500;

const ParticipantDurationCell: FC<{
  anchorKey: string;
  online: boolean;
  durationSec?: number | null;
}> = memo(({ anchorKey, online, durationSec }) => {
  const active = online && durationSec != null && Number.isFinite(durationSec) && durationSec >= 0;
  const nowSec = useSharedSecondClock(!active);

  useEffect(() => {
    if (!active) {
      durationAnchors.delete(anchorKey);
      return;
    }
    const baseSec = Math.floor(durationSec);
    const prev = durationAnchors.get(anchorKey);
    if (!prev || prev.baseSec !== baseSec) {
      if (durationAnchors.size >= MAX_DURATION_ANCHORS) {
        const firstKey = durationAnchors.keys().next().value;
        if (firstKey !== undefined) durationAnchors.delete(firstKey);
      }
      durationAnchors.set(anchorKey, { baseSec, anchorAt: Math.floor(Date.now() / 1000) });
    }
  }, [anchorKey, active, durationSec]);

  if (!active) {
    return (
      <td className="ops-mono ops-tabular" style={{ color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
        —
      </td>
    );
  }

  const baseSec = Math.floor(durationSec);
  const anchor = durationAnchors.get(anchorKey);
  const elapsed = anchor && anchor.baseSec === baseSec ? Math.max(0, nowSec - anchor.anchorAt) : 0;
  const displaySec = baseSec + elapsed;

  return (
    <td className="ops-mono ops-tabular" style={{ color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
      {formatDuration(displaySec)}
    </td>
  );
});

export interface CallingTargetInfo {
  id: string;
  name: string;
  protocol: string;
}

export interface ParticipantGroupPanelProps {
  conf: ConferenceSummary | null;
  confs: ConferenceSummary[];
  parts: ParticipantInfo[];
  callingTargets?: CallingTargetInfo[];
  onCancelCalling?: (id: string) => void;
  cells?: Array<string | null>;
  totalSlots?: number;
  selParts: string[];
  setSelParts: Dispatch<SetStateAction<string[]>>;
  touchMode?: boolean;
  touchPick?: DragPayload | null;
  onTouchPick?: (payload: DragPayload | null) => void;
  onQuickPlace?: (idx: number, pid: string, label?: string) => void;
  onClearCell?: (idx: number) => void;
  onAction?: (action: string, ids: string[], on?: boolean) => void | Promise<void>;
  onMove?: (toConf: string, ids: string[]) => void;
  searchInputRef?: RefObject<HTMLInputElement | null>;
}

const ParticipantGroupPanelComponent: FC<ParticipantGroupPanelProps> = ({
  conf,
  confs,
  parts,
  callingTargets = [],
  onCancelCalling,
  cells = [],
  totalSlots = 0,
  selParts,
  setSelParts,
  touchMode = false,
  touchPick = null,
  onTouchPick,
  onQuickPlace,
  onClearCell,
  onAction,
  onMove,
  searchInputRef,
}) => {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<
    'all' | 'connected' | 'onstage' | 'speaking' | 'unmuted' | 'weak' | 'muted' | 'disconnected' | 'selected'
  >('all');
  const [selectMenuOpen, setSelectMenuOpen] = useState(false);
  const [selectMenuPos, setSelectMenuPos] = useState<{ left: number; top?: number; bottom?: number }>({ left: 0, top: 0 });
  const [pinMenu, setPinMenu] = useState<{ confId: string; pid: string; label: string; left: number; top: number } | null>(null);
  const [targetConf, setTargetConf] = useState<{ confId: string; targetId: string } | null>(null);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const [touchSheetPartId, setTouchSheetPartId] = useState<string | null>(null);
  const [batchBusy, setBatchBusy] = useState(false);
  const [pendingPartIds, setPendingPartIds] = useState<Record<string, boolean>>({});
  const lastClickedIdRef = useRef<string | null>(null);
  const touchSheetPart = useMemo(
    () => (touchSheetPartId ? parts.find((p) => p.id === touchSheetPartId) ?? null : null),
    [parts, touchSheetPartId]
  );

  const selectRef = useRef<HTMLDivElement | null>(null);
  const selectMenuRef = useRef<HTMLDivElement | null>(null);
  const pinMenuRef = useRef<HTMLDivElement | null>(null);
  const headCheckRef = useRef<HTMLInputElement | null>(null);
  const tableWrapRef = useRef<HTMLDivElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const holdStartRef = useRef<{ x: number; y: number } | null>(null);
  const holdFiredRef = useRef(false);
  const effectiveFilter = filter === 'selected' && selParts.length === 0 ? 'all' : filter;
  const scrollKey = `${conf?.id ?? ''}|${effectiveFilter}|${search}`;
  const [scrollState, setScrollState] = useState<{ key: string; top: number }>({ key: '', top: 0 });
  const scrollTop = scrollState.key === scrollKey ? scrollState.top : 0;
  const [viewportH, setViewportH] = useState(420);
  const [propsPart, setPropsPart] = useState<ParticipantInfo | null>(null);
  const { menuState, openMenu, closeMenu } = useContextMenu();

  const cancelHold = useCallback(() => {
    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    holdStartRef.current = null;
  }, []);

  useEffect(() => () => cancelHold(), [cancelHold]);

  useEffect(() => {
    if (!touchSheetPartId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setTouchSheetPartId(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [touchSheetPartId]);

  useEffect(() => {
    if (tableWrapRef.current) tableWrapRef.current.scrollTop = 0;
  }, [scrollKey]);

  useEffect(() => {
    const ids = new Set(parts.map((p) => p.id));
    setSelParts((cur) => {
      const next = cur.filter((id) => ids.has(id));
      return next.length === cur.length ? cur : next;
    });
  }, [parts, setSelParts]);

  useEffect(() => {
    if (!selectMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target;
      if (
        t instanceof Node &&
        !selectRef.current?.contains(t) &&
        !selectMenuRef.current?.contains(t)
      ) {
        setSelectMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectMenuOpen(false);
    };
    const onClose = () => setSelectMenuOpen(false);
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', onClose);
    window.addEventListener('scroll', onClose, true);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onClose);
      window.removeEventListener('scroll', onClose, true);
    };
  }, [selectMenuOpen]);

  useEffect(() => {
    const el = tableWrapRef.current;
    if (!el) return;
    const updateH = () => setViewportH(el.clientHeight || 420);
    updateH();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateH) : null;
    ro?.observe(el);
    return () => {
      ro?.disconnect();
      if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const handleTableScroll = useCallback(() => {
    if (rafRef.current != null) return;
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null;
      if (tableWrapRef.current) setScrollState({ key: scrollKey, top: tableWrapRef.current.scrollTop });
    });
  }, [scrollKey]);

  const callingSet = useMemo(() => {
    const s = new Set<string>();
    for (const t of callingTargets) {
      const id = String(t.id);
      s.add(id);
      s.add(stripProtoPrefix(id));
    }
    return s;
  }, [callingTargets]);
  const optimisticCallingRows = useMemo(() => {
    if (callingTargets.length === 0) return callingTargets;
    const existingIds = new Set<string>();
    for (const p of parts) {
      const id = String(p.id);
      existingIds.add(id);
      existingIds.add(stripProtoPrefix(id));
    }
    return callingTargets.filter((t) => {
      const id = String(t.id);
      return !existingIds.has(id) && !existingIds.has(stripProtoPrefix(id));
    });
  }, [callingTargets, parts]);

  const selSet = useMemo(() => new Set(selParts), [selParts]);
  const cellIdxMap = useMemo(() => {
    const m = new Map<string, number>();
    cells.forEach((cid, i) => {
      if (cid && !m.has(cid)) m.set(cid, i);
    });
    return m;
  }, [cells]);

  const stats = useMemo(() => {
    let connected = 0;
    let muted = 0;
    let unmuted = 0;
    let speaking = 0;
    let weak = 0;
    let onstage = 0;
    for (const p of parts) {
      if (p.online) {
        connected++;
        if (p.media?.mic) unmuted++;
        else muted++;
        if (p.speaking) speaking++;
        const st = p.stats;
        if (st && ((st.rxLossPct ?? 0) >= 1 || (st.txLossPct ?? 0) >= 1)) weak++;
        if (cellIdxMap.has(p.id)) onstage++;
      }
    }
    return { all: parts.length, connected, disconnected: parts.length - connected, muted, unmuted, speaking, weak, onstage };
  }, [parts, cellIdxMap]);

  const filterSelSet = effectiveFilter === 'selected' ? selSet : null;

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = parts.filter((p) => {
      if (effectiveFilter === 'connected' && !p.online) return false;
      if (effectiveFilter === 'disconnected' && p.online) return false;
      if (effectiveFilter === 'muted' && !(p.online && !p.media?.mic)) return false;
      if (effectiveFilter === 'unmuted' && !(p.online && p.media?.mic)) return false;
      if (effectiveFilter === 'speaking' && !(p.online && p.speaking)) return false;
      if (effectiveFilter === 'onstage' && !(p.online && cellIdxMap.has(p.id))) return false;
      if (effectiveFilter === 'weak') {
        const st = p.stats;
        const isWeak = p.online && st && ((st.rxLossPct ?? 0) >= 1 || (st.txLossPct ?? 0) >= 1);
        if (!isWeak) return false;
      }
      if (filterSelSet && !filterSelSet.has(p.id)) return false;
      if (!q) return true;
      return `${p.name || ''} ${p.id || ''} ${p.protocol || ''}`.toLowerCase().includes(q);
    });
    // Smart Priority Sort: Raised Hand -> Lecturer -> Speaking -> On-Stage (#1..#N) -> Online -> Disconnected
    return filtered.sort((a, b) => {
      const rank = (p: ParticipantInfo) => {
        if (!p.online) return 1000;
        if (p.requestingFloor) return 0;
        if (p.isLecturer) return 1;
        if (p.speaking) return 2;
        const idx = cellIdxMap.get(p.id);
        if (idx !== undefined) return 10 + idx;
        return 500;
      };
      const diff = rank(a) - rank(b);
      if (diff !== 0) return diff;
      return viCollator.compare(a.name || a.id, b.name || b.id);
    });
  }, [parts, effectiveFilter, search, filterSelSet, cellIdxMap]);

  const visibleIds = useMemo(() => visible.map((p) => p.id), [visible]);
  const visibleIdSet = useMemo(() => new Set(visibleIds), [visibleIds]);
  const allChecked = visibleIds.length > 0 && visibleIds.every((id) => selSet.has(id));
  const someChecked = visibleIds.some((id) => selSet.has(id));

  useEffect(() => {
    if (headCheckRef.current) headCheckRef.current.indeterminate = someChecked && !allChecked;
  }, [someChecked, allChecked]);

  const currentConfId = String(conf?.id ?? '');
  const activePinMenu = pinMenu && pinMenu.confId === currentConfId ? pinMenu : null;

  useEffect(() => {
    lastClickedIdRef.current = null;
  }, [conf?.id]);

  useEffect(() => {
    if (!activePinMenu) return;
    const close = () => setPinMenu(null);
    const onMouseDown = (e: MouseEvent) => {
      if (pinMenuRef.current && e.target instanceof Node && pinMenuRef.current.contains(e.target)) return;
      close();
    };
    const onScroll = (e: Event) => {
      if (pinMenuRef.current && e.target instanceof Node && pinMenuRef.current.contains(e.target)) return;
      close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('mousedown', onMouseDown);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [activePinMenu]);

  const toggleAll = () => {
    if (allChecked) setSelParts((cur) => cur.filter((id) => !visibleIdSet.has(id)));
    else setSelParts((cur) => [...new Set([...cur, ...visibleIds])]);
  };

  const toggleOne = (id: string, shiftKey = false) => {
    if (shiftKey && lastClickedIdRef.current && lastClickedIdRef.current !== id) {
      const a = visibleIds.indexOf(lastClickedIdRef.current);
      const b = visibleIds.indexOf(id);
      if (a >= 0 && b >= 0) {
        const [lo, hi] = a < b ? [a, b] : [b, a];
        const range = visibleIds.slice(lo, hi + 1);
        setSelParts((cur) => [...new Set([...cur, ...range])]);
        lastClickedIdRef.current = id;
        return;
      }
    }
    lastClickedIdRef.current = id;
    setSelParts((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
  };

  const hasSel = selParts.length > 0;
  const selectedOnlineIds = useMemo(() => {
    if (!selParts.length) return [] as string[];
    const onlineSet = new Set(parts.filter((p) => p.online).map((p) => p.id));
    return selParts.filter((id) => onlineSet.has(id));
  }, [parts, selParts]);
  const selectedOfflineIds = useMemo(() => {
    if (!selParts.length) return [] as string[];
    const onlineSet = new Set(parts.filter((p) => p.online).map((p) => p.id));
    return selParts.filter((id) => !onlineSet.has(id));
  }, [parts, selParts]);
  const hasSelOnline = selectedOnlineIds.length > 0;
  const hasSelOffline = selectedOfflineIds.length > 0;
  const disconnectedIds = useMemo(() => parts.filter((p) => !p.online).map((p) => p.id), [parts]);
  const otherConfs = useMemo(() => confs.filter((c) => String(c.id) !== String(conf?.id)), [confs, conf?.id]);
  const activeTargetConf =
    targetConf && targetConf.confId === currentConfId && otherConfs.some((o) => String(o.id) === targetConf.targetId)
      ? targetConf.targetId
      : '';

  const runAction = async (action: string, ids: string[], on?: boolean, isBatch = false) => {
    if (!onAction || ids.length === 0) return;
    if (isBatch) setBatchBusy(true);
    setPendingPartIds((cur) => {
      const next = { ...cur };
      for (const id of ids) next[id] = true;
      return next;
    });
    try {
      await onAction(action, ids, on);
    } finally {
      if (isBatch) setBatchBusy(false);
      setPendingPartIds((cur) => {
        const next = { ...cur };
        for (const id of ids) delete next[id];
        return next;
      });
    }
  };

  const batchAct = (action: string, on: boolean) => {
    if (batchBusy) return;
    if (action === 'call') {
      if (!hasSelOffline) return;
      void runAction('call', selectedOfflineIds, true, true);
      return;
    }
    if (!hasSelOnline) return;
    if (action === 'disconnect') {
      setConfirmDisconnect(true);
      return;
    }
    void runAction(action, selectedOnlineIds, on, true);
  };

  const quickSelect = (mode: string) => {
    setSelectMenuOpen(false);
    if (mode === 'all') setSelParts(visible.map((p) => p.id));
    else if (mode === 'connected') setSelParts(parts.filter((p) => p.online).map((p) => p.id));
    else if (mode === 'disconnected') setSelParts(parts.filter((p) => !p.online).map((p) => p.id));
    else if (mode === 'muted') setSelParts(parts.filter((p) => p.online && !p.media?.mic).map((p) => p.id));
    else if (mode === 'unmuted') setSelParts(parts.filter((p) => p.online && p.media?.mic).map((p) => p.id));
    else if (mode === 'invert') setSelParts(parts.filter((p) => !selSet.has(p.id)).map((p) => p.id));
    else if (mode === 'clear') setSelParts([]);
  };

  const toggleSelectMenu = () => {
    if (selectMenuOpen) {
      setSelectMenuOpen(false);
      return;
    }
    const rect = selectRef.current?.getBoundingClientRect();
    if (rect) {
      const spaceBelow = window.innerHeight - rect.bottom;
      const openUp = spaceBelow < 240 && rect.top > spaceBelow;
      setSelectMenuPos(
        openUp
          ? { left: Math.max(8, rect.left), bottom: window.innerHeight - rect.top + 4 }
          : { left: Math.max(8, rect.left), top: rect.bottom + 4 }
      );
    }
    setSelectMenuOpen(true);
  };

  // Virtualization window for >50 rows (density-aware for Touch Mode, preserves zebra-stripe parity)
  const rowHeight = touchMode ? 46 : VIRTUAL_ROW_HEIGHT;
  const isVirtualized = visible.length > VIRTUAL_THRESHOLD;
  const rawStart = isVirtualized ? Math.max(0, Math.floor(scrollTop / rowHeight) - VIRTUAL_OVERSCAN) : 0;
  const startIdx = isVirtualized && rawStart > 0 && rawStart % 2 === 1 ? rawStart - 1 : rawStart;
  const endIdx = isVirtualized
    ? Math.min(visible.length, Math.ceil((scrollTop + viewportH) / rowHeight) + VIRTUAL_OVERSCAN)
    : visible.length;
  const sliced = isVirtualized ? visible.slice(startIdx, endIdx) : visible;
  const padTop = isVirtualized ? startIdx * rowHeight : 0;
  const padBottom = isVirtualized ? (visible.length - endIdx) * rowHeight : 0;

  return (
    <div style={styles.wrap}>
      <div style={styles.toolbar}>
        <div ref={selectRef} style={{ position: 'relative' }}>
          <button
            type="button"
            className={`ops-btn ops-btn--xs${selectMenuOpen ? ' ops-btn--sky-soft' : ''}`}
            style={{ height: 26, padding: '0 6px' }}
            onClick={toggleSelectMenu}
            title="Chọn nhanh nhóm điểm cầu"
          >
            <Users size={13} />
            <ChevronDown size={11} />
          </button>
          {selectMenuOpen &&
            createPortal(
              <div
                ref={selectMenuRef}
                className="ops-popover"
                style={{ ...styles.selectDrop, ...selectMenuPos }}
              >
                <button type="button" className="ops-menu-item" style={styles.dropItem} disabled={visible.length === 0} onClick={() => quickSelect('all')}>
                  <span>Chọn tất cả đang lọc</span>
                  <span className="ops-mono ops-tabular" style={styles.dropCount}>{visible.length}</span>
                </button>
                <button type="button" className="ops-menu-item" style={styles.dropItem} disabled={stats.connected === 0} onClick={() => quickSelect('connected')}>
                  <span>Đang kết nối</span>
                  <span className="ops-mono ops-tabular" style={styles.dropCount}>{stats.connected}</span>
                </button>
                <button type="button" className="ops-menu-item" style={styles.dropItem} disabled={stats.disconnected === 0} onClick={() => quickSelect('disconnected')}>
                  <span>Chưa kết nối</span>
                  <span className="ops-mono ops-tabular" style={styles.dropCount}>{stats.disconnected}</span>
                </button>
                <button type="button" className="ops-menu-item" style={styles.dropItem} disabled={stats.unmuted === 0} onClick={() => quickSelect('unmuted')}>
                  <span>Đang mở mic</span>
                  <span className="ops-mono ops-tabular" style={styles.dropCount}>{stats.unmuted}</span>
                </button>
                <button type="button" className="ops-menu-item" style={styles.dropItem} disabled={stats.muted === 0} onClick={() => quickSelect('muted')}>
                  <span>Đang tắt mic</span>
                  <span className="ops-mono ops-tabular" style={styles.dropCount}>{stats.muted}</span>
                </button>
                <div style={{ height: 1, backgroundColor: 'var(--border-subtle)', margin: '4px 0' }} />
                <button type="button" className="ops-menu-item" style={styles.dropItem} disabled={parts.length === 0} onClick={() => quickSelect('invert')}>
                  <span>Đảo ngược lựa chọn</span>
                </button>
                <button
                  type="button"
                  className="ops-menu-item"
                  style={{ ...styles.dropItem, color: 'var(--badge-red-text)' }}
                  disabled={selParts.length === 0}
                  onClick={() => quickSelect('clear')}
                >
                  <span>Bỏ chọn tất cả</span>
                </button>
              </div>,
              document.body
            )}
        </div>

        <span className="ops-divider-v" />

        <div style={styles.iconGroup}>
          <button type="button" className="ops-icon-btn" style={styles.actBtn} disabled={batchBusy || !hasSelOnline} title={hasSelOnline ? `Tắt mic (${selectedOnlineIds.length} đang kết nối)` : 'Chọn điểm cầu đang kết nối để tắt mic'} onClick={() => batchAct('mic', false)}><MicOff size={13} /></button>
          <button type="button" className="ops-icon-btn" style={styles.actBtn} disabled={batchBusy || !hasSelOnline} title={hasSelOnline ? `Bật mic (${selectedOnlineIds.length} đang kết nối)` : 'Chọn điểm cầu đang kết nối để bật mic'} onClick={() => batchAct('mic', true)}><Mic size={13} /></button>
          <button type="button" className="ops-icon-btn" style={styles.actBtn} disabled={batchBusy || !hasSelOnline} title={hasSelOnline ? `Tắt camera (${selectedOnlineIds.length} đang kết nối)` : 'Chọn điểm cầu đang kết nối để tắt camera'} onClick={() => batchAct('camera', false)}><VideoOff size={13} /></button>
          <button type="button" className="ops-icon-btn" style={styles.actBtn} disabled={batchBusy || !hasSelOnline} title={hasSelOnline ? `Bật camera (${selectedOnlineIds.length} đang kết nối)` : 'Chọn điểm cầu đang kết nối để bật camera'} onClick={() => batchAct('camera', true)}><Video size={13} /></button>
        </div>

        <span className="ops-divider-v" />

        <div style={styles.iconGroup}>
          <button type="button" className="ops-icon-btn" style={styles.actBtn} disabled={batchBusy || !hasSelOnline} title={hasSelOnline ? `Tắt loa (${selectedOnlineIds.length} đang kết nối)` : 'Chọn điểm cầu đang kết nối để tắt loa'} onClick={() => batchAct('audioOut', false)}><VolumeX size={13} /></button>
          <button type="button" className="ops-icon-btn" style={styles.actBtn} disabled={batchBusy || !hasSelOnline} title={hasSelOnline ? `Bật loa (${selectedOnlineIds.length} đang kết nối)` : 'Chọn điểm cầu đang kết nối để bật loa'} onClick={() => batchAct('audioOut', true)}><Volume2 size={13} /></button>
          <button type="button" className="ops-icon-btn" style={styles.actBtn} disabled={batchBusy || !hasSelOnline} title={hasSelOnline ? `Tắt nhận hình (${selectedOnlineIds.length} đang kết nối)` : 'Chọn điểm cầu đang kết nối để tắt nhận hình'} onClick={() => batchAct('videoOut', false)}><MonitorOff size={13} /></button>
          <button type="button" className="ops-icon-btn" style={styles.actBtn} disabled={batchBusy || !hasSelOnline} title={hasSelOnline ? `Bật nhận hình (${selectedOnlineIds.length} đang kết nối)` : 'Chọn điểm cầu đang kết nối để bật nhận hình'} onClick={() => batchAct('videoOut', true)}><Monitor size={13} /></button>
        </div>

        <span className="ops-divider-v" />

        <div style={styles.iconGroup}>
          <button type="button" className="ops-btn ops-btn--xs ops-btn--emerald-soft" style={styles.actBtn} disabled={batchBusy || !hasSelOffline || !conf?.active} title={hasSelOffline ? `Gọi (${selectedOfflineIds.length} chưa kết nối)` : 'Chọn điểm cầu chưa kết nối để gọi'} onClick={() => batchAct('call', true)}><Phone size={12} /></button>
          <button type="button" className="ops-btn ops-btn--xs ops-btn--red-soft" style={styles.actBtn} disabled={batchBusy || !hasSelOnline} title={hasSelOnline ? `Ngắt kết nối (${selectedOnlineIds.length} đang kết nối)` : 'Chọn điểm cầu đang kết nối để ngắt'} onClick={() => batchAct('disconnect', false)}><PhoneOff size={12} /></button>
        </div>

        {hasSel && (
          <button type="button" className="ops-btn ops-btn--xs ops-btn--sky-soft" style={{ height: 24, gap: 4 }} onClick={() => setSelParts([])} title="Bỏ chọn tất cả">
            <span>Chọn {selParts.length}</span>
            <X size={11} />
          </button>
        )}

        <button
          type="button"
          className="ops-btn ops-btn--xs ops-btn--emerald-soft"
          style={styles.actBtn}
          disabled={batchBusy || disconnectedIds.length === 0 || !conf?.active}
          title={`Gọi lại tất cả điểm cầu đã ngắt (${disconnectedIds.length})`}
          onClick={() => void runAction('call', disconnectedIds, true, true)}
        >
          <RefreshCw size={12} className={batchBusy ? 'ops-spin' : ''} />
        </button>

        <div className="ops-search-box" style={{ flex: '1 1 160px', maxWidth: 260, height: 26 }}>
          <Search size={12} color="var(--text-dim)" />
          <input
            ref={searchInputRef}
            className="ops-bare-input"
            style={{ fontSize: 11.5 }}
            placeholder="Tìm tên, số, giao thức... (Ctrl+F)"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {search && (
            <button type="button" className="ops-search-clear" onClick={() => setSearch('')}>
              <X size={11} />
            </button>
          )}
        </div>

        <div className="ops-segmented" style={{ marginLeft: 'auto', flexWrap: 'wrap' }}>
          <button type="button" className={`ops-segmented__btn${effectiveFilter === 'all' ? ' ops-segmented__btn--active' : ''}`} onClick={() => setFilter('all')}>Tất cả {stats.all}</button>
          <button type="button" className={`ops-segmented__btn${effectiveFilter === 'connected' ? ' ops-segmented__btn--active' : ''}`} onClick={() => setFilter('connected')}>Kết nối {stats.connected}</button>
          {stats.onstage > 0 && (
            <button type="button" className={`ops-segmented__btn${effectiveFilter === 'onstage' ? ' ops-segmented__btn--active' : ''}`} onClick={() => setFilter('onstage')}>Sân khấu {stats.onstage}</button>
          )}
          {stats.speaking > 0 && (
            <button type="button" className={`ops-segmented__btn${effectiveFilter === 'speaking' ? ' ops-segmented__btn--active' : ''}`} onClick={() => setFilter('speaking')}>Đang nói {stats.speaking}</button>
          )}
          {stats.unmuted > 0 && (
            <button type="button" className={`ops-segmented__btn${effectiveFilter === 'unmuted' ? ' ops-segmented__btn--active' : ''}`} onClick={() => setFilter('unmuted')}>Bật mic {stats.unmuted}</button>
          )}
          {stats.weak > 0 && (
            <button type="button" className={`ops-segmented__btn${effectiveFilter === 'weak' ? ' ops-segmented__btn--active' : ''}`} style={{ color: 'var(--badge-amber-text)' }} onClick={() => setFilter('weak')}>Mạng yếu {stats.weak}</button>
          )}
          <button type="button" className={`ops-segmented__btn${effectiveFilter === 'muted' ? ' ops-segmented__btn--active' : ''}`} onClick={() => setFilter('muted')}>Tắt mic {stats.muted}</button>
          <button type="button" className={`ops-segmented__btn${effectiveFilter === 'disconnected' ? ' ops-segmented__btn--active' : ''}`} onClick={() => setFilter('disconnected')}>Ngắt {stats.disconnected}</button>
          {hasSel && (
            <button type="button" className={`ops-segmented__btn${effectiveFilter === 'selected' ? ' ops-segmented__btn--active' : ''}`} onClick={() => setFilter('selected')}>Đã chọn {selParts.length}</button>
          )}
        </div>
      </div>

      {hasSelOnline && otherConfs.length > 0 && (
        <div className="ops-subpanel" style={styles.transferBar}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11.5, fontWeight: 600, color: 'var(--text-secondary)' }}>
            <ArrowRightLeft size={13} color="var(--text-accent)" />
            Điều chuyển nhóm sang phòng khác:
          </span>
          <select
            className="ops-select ops-select--sm"
            style={{ minWidth: 210 }}
            value={activeTargetConf}
            onChange={(e) => setTargetConf(e.target.value ? { confId: currentConfId, targetId: e.target.value } : null)}
          >
            <option value="">-- Chọn phòng hội nghị đích --</option>
            {otherConfs.map((o) => (
              <option key={o.id} value={o.id}>
                {o.number || o.id} · {o.name} {o.active ? '(Đang họp)' : '(Chưa bật)'}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="ops-btn ops-btn--sm ops-btn--primary"
            disabled={!activeTargetConf}
            onClick={() => {
              onMove?.(activeTargetConf, selectedOnlineIds);
              setTargetConf(null);
            }}
          >
            Chuyển ({selectedOnlineIds.length})
          </button>
        </div>
      )}

      <div
        ref={tableWrapRef}
        className="rmx-table-wrap"
        style={{ flex: 1, minHeight: 0, overflow: 'auto' }}
        onScroll={isVirtualized ? handleTableScroll : undefined}
      >
        <table className="rmx-table rmx-grid">
          <thead>
            <tr>
              <th style={{ width: 28, textAlign: 'center' }}>
                <input ref={headCheckRef} type="checkbox" checked={allChecked} onChange={toggleAll} />
              </th>
              <th>Tên điểm cầu</th>
              <th>Vai trò</th>
              <th>Trạng thái</th>
              <th>Giao thức</th>
              <th>Số</th>
              <th>Codec</th>
              <th>Độ phân giải</th>
              <th>FPS</th>
              <th>Bitrate</th>
              <th>Loss</th>
              <th>Jitter / CH</th>
              <th>Thời lượng</th>
              <th style={{ textAlign: 'center' }}>Ô</th>
              <th style={{ textAlign: 'right' }}>Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {visible.length === 0 && optimisticCallingRows.length === 0 ? (
              <tr>
                <td colSpan={15} style={{ padding: '18px 10px', textAlign: 'center', color: 'var(--text-muted)' }}>
                  {parts.length === 0 ? 'Chưa có điểm cầu nào trong hội nghị này.' : 'Không có điểm cầu nào khớp bộ lọc.'}
                </td>
              </tr>
            ) : (
              <>
                {optimisticCallingRows.map((c) => (
                  <tr key={`calling:${c.id}`} style={{ backgroundColor: 'var(--surface-sub)' }}>
                    <td style={{ textAlign: 'center' }} />
                    <td style={{ fontWeight: 700 }}>{c.name || c.id}</td>
                    <td style={{ color: 'var(--text-dim)' }}>—</td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontWeight: 600, color: 'var(--text-accent)', whiteSpace: 'nowrap' }}>
                        <Loader2 size={11} className="ops-spin" />
                        <span>Đang gọi...</span>
                      </span>
                    </td>
                    <td className="ops-mono" style={{ color: 'var(--text-muted)', textTransform: 'uppercase', whiteSpace: 'nowrap' }}>{c.protocol || 'SIP'}</td>
                    <td className="ops-mono" style={{ color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>{c.id}</td>
                    <td className="ops-mono" style={{ color: 'var(--text-dim)' }}>—</td>
                    <td className="ops-mono" style={{ color: 'var(--text-dim)' }}>—</td>
                    <td className="ops-mono" style={{ color: 'var(--text-dim)' }}>—</td>
                    <td className="ops-mono" style={{ color: 'var(--text-dim)' }}>—</td>
                    <td className="ops-mono" style={{ color: 'var(--text-dim)' }}>—</td>
                    <td className="ops-mono" style={{ color: 'var(--text-dim)' }}>—</td>
                    <td className="ops-mono" style={{ color: 'var(--text-dim)' }}>—</td>
                    <td style={{ textAlign: 'center', color: 'var(--text-dim)' }}>—</td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      {onCancelCalling && (
                        <button
                          type="button"
                          className="ops-btn ops-btn--xs ops-btn--red-soft"
                          style={{ height: 22, padding: '0 7px' }}
                          title="Hủy cuộc gọi đang thực hiện"
                          onClick={() => onCancelCalling(c.id)}
                        >
                          <X size={10} /> Hủy
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
                {padTop > 0 && (
                  <tr aria-hidden="true">
                    <td colSpan={15} style={{ height: padTop, padding: 0, border: 'none' }} />
                  </tr>
                )}
                {sliced.map((p) => {
                  const isSel = selSet.has(p.id);
                  const m = p.media || {};
                  const st = p.stats;
                  const cellIdx = cellIdxMap.get(p.id) ?? -1;
                  const rxRes = st?.rxResolution || st?.videoRx || null;
                  const txRes = st?.txResolution || st?.videoTx || null;
                  const resText = rxRes || txRes ? `${rxRes || '–'} / ${txRes || '–'}` : '—';
                  const fpsText =
                    st?.rxFPS != null || st?.txFPS != null
                      ? `${st.rxFPS ?? '–'}/${st.txFPS ?? '–'}`
                      : st?.fps != null
                        ? String(st.fps)
                        : '—';
                  const brText =
                    st?.rxBitrate != null || st?.txBitrate != null
                      ? `${fmtKbps(st.rxBitrate)}/${fmtKbps(st.txBitrate)}`
                      : '—';
                  const maxLoss =
                    st?.rxLossPct != null || st?.txLossPct != null
                      ? Math.max(st.rxLossPct ?? 0, st.txLossPct ?? 0)
                      : null;
                  const lossText =
                    st?.rxLossPct != null || st?.txLossPct != null
                      ? `${st.rxLossPct ?? 0}%/${st.txLossPct ?? 0}%`
                      : '—';
                  const dur = st?.durationSec ?? p.duration;

                  const rowCls = [
                    isSel ? 'rmx-row--selected' : p.speaking ? 'rmx-row--speaking' : '',
                    !p.online ? 'rmx-row--disconnected' : '',
                  ]
                    .filter(Boolean)
                    .join(' ');

                  const dotState: DotState = !p.online
                    ? 'disconnected'
                    : maxLoss != null && maxLoss >= 5
                      ? 'error'
                      : maxLoss != null && maxLoss >= 1
                        ? 'warning'
                        : 'online';
                  const statusLabel = !p.online
                    ? 'Chưa kết nối'
                    : dotState === 'error'
                      ? 'Mạng kém'
                      : dotState === 'warning'
                        ? 'Cảnh báo'
                        : 'Kết nối';
                  const statusColor = !p.online
                    ? 'var(--text-muted)'
                    : dotState === 'error'
                      ? 'var(--badge-red-text)'
                      : dotState === 'warning'
                        ? 'var(--badge-amber-text)'
                        : 'var(--text-success)';

                  const isTouchPicked = touchMode && touchPick?.kind === 'participant' && touchPick.id === p.id;
                  const isCallingRow = !p.online && (callingSet.has(String(p.id)) || callingSet.has(stripProtoPrefix(String(p.id))));
                  const canDragRow = !touchMode && !isCallingRow;

                  return (
                    <tr
                      key={p.id}
                      className={rowCls}
                      style={
                        isTouchPicked
                          ? { outline: '1px solid var(--accent-primary)', backgroundColor: 'var(--surface-tab-active)', cursor: 'pointer' }
                          : touchMode
                            ? { cursor: 'pointer' }
                            : undefined
                      }
                      onContextMenu={(e) => {
                        const targetRows = isSel && selParts.length > 0
                          ? parts.filter((item) => selSet.has(item.id))
                          : [p];
                        if (!isSel) setSelParts([p.id]);
                        const targetIds = targetRows.map((item) => item.id);
                        const pinnedIds = new Set(Array.from(cellIdxMap.keys()));
                        openMenu(
                          e,
                          buildParticipantMenuItems(targetRows, pinnedIds, {
                            canStagePin: totalSlots > 0 && !!onQuickPlace,
                            onCall: () => onAction?.('call', targetIds, true),
                            onDisconnect: () => onAction?.('disconnect', targetIds, false),
                            onRemove: () => onAction?.('remove', targetIds, false),
                            onMic: (on) => onAction?.('mic', targetIds, on),
                            onBlockMic: (blocked) => onAction?.('blockMic', targetIds, blocked),
                            onCamera: (on) => onAction?.('camera', targetIds, on),
                            onSetLecturer: (on) => onAction?.('lecturer', [targetIds[0]], on),
                            onPresentation: (on) => onAction?.(on ? 'giveFloor' : 'stopPresentation', [targetIds[0]], on),
                            onSetRole: (role) => onAction?.('role', targetIds, role === 'chair'),
                            onPinToStage: () => {
                              const freeIdx = Array.from({ length: totalSlots }, (_, idx) => idx).find((idx) => !cells[idx]);
                              onQuickPlace?.(freeIdx ?? 0, p.id, p.name || p.id);
                            },
                            onUnpinFromStage: () => {
                              targetRows.forEach((row) => {
                                const idx = cellIdxMap.get(row.id);
                                if (idx != null) onClearCell?.(idx);
                              });
                            },
                            onViewProperties: () => setPropsPart(p),
                          })
                        );
                      }}
                      onPointerDown={(e) => {
                        if (!touchMode) return;
                        const el = e.target as HTMLElement | null;
                        if (el?.closest('button, input, a, select')) return;
                        holdFiredRef.current = false;
                        holdStartRef.current = { x: e.clientX, y: e.clientY };
                        if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
                        holdTimerRef.current = setTimeout(() => {
                          holdFiredRef.current = true;
                          setTouchSheetPartId(p.id);
                        }, 450);
                      }}
                      onPointerMove={(e) => {
                        if (!holdStartRef.current) return;
                        if (Math.hypot(e.clientX - holdStartRef.current.x, e.clientY - holdStartRef.current.y) > 10) {
                          cancelHold();
                        }
                      }}
                      onPointerUp={cancelHold}
                      onPointerCancel={cancelHold}
                      onClick={(e) => {
                        if (!touchMode) return;
                        const el = e.target as HTMLElement | null;
                        if (el?.closest('button, input, a, select')) return;
                        if (holdFiredRef.current) {
                          holdFiredRef.current = false;
                          return;
                        }
                        toggleOne(p.id);
                        if (isTouchPicked) {
                          onTouchPick?.(null);
                        } else {
                          onTouchPick?.({ kind: 'participant', id: p.id, conf: String(conf?.id || ''), label: p.name || p.id });
                        }
                      }}
                    >
                      <td style={{ textAlign: 'center' }}>
                        <input
                          type="checkbox"
                          checked={isSel}
                          onChange={() => {}}
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleOne(p.id, e.shiftKey);
                          }}
                          title="Chọn (giữ Shift + click để chọn dải)"
                        />
                      </td>
                      <td>
                        <div
                          draggable={canDragRow}
                          onDragStart={(e) => {
                            if (!canDragRow) {
                              e.preventDefault();
                              return;
                            }
                            e.stopPropagation();
                            setDrag(e, { kind: 'participant', id: p.id, conf: String(conf?.id || ''), label: p.name || p.id });
                          }}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 5,
                            minWidth: 0,
                            cursor: canDragRow ? 'grab' : undefined,
                            userSelect: canDragRow ? 'none' : undefined,
                          }}
                          title={canDragRow ? `${p.name || p.id} — kéo thả vào ô trên Sân khấu để ghim` : undefined}
                        >
                          {canDragRow && <GripVertical size={11} color="var(--text-dim)" style={{ flexShrink: 0 }} />}
                          <span style={{ fontWeight: 700, whiteSpace: 'nowrap' }}>{p.name || p.id}</span>
                          {p.speaking && (
                            <span title="Đang nói" style={{ display: 'inline-flex', color: 'var(--badge-emerald-text)', flexShrink: 0 }}>
                              <AudioLines size={12} />
                            </span>
                          )}
                          {p.isLecturer && <span className="ops-badge ops-badge--amber">Giảng viên</span>}
                          {p.presenting && <span className="ops-badge ops-badge--sky">Trình chiếu</span>}
                          {p.requestingFloor && (
                            <button
                              type="button"
                              className="ops-btn ops-btn--xs ops-btn--amber"
                              style={{ height: 18, padding: '0 5px', fontSize: 10 }}
                              title="Bấm để cho phát biểu (bật mic + giảng viên)"
                              onClick={() => onAction?.('giveFloor', [p.id], true)}
                            >
                              <Hand size={10} /> Cho phát biểu
                            </button>
                          )}
                        </div>
                      </td>
                      <td style={{ whiteSpace: 'nowrap', fontSize: 10.5, color: p.role === 'chair' || p.isModerator ? 'var(--text-accent)' : 'var(--text-muted)' }}>
                        {p.role === 'chair' || p.isModerator ? 'Chủ tọa' : p.isLecturer ? 'Giảng viên' : 'Thành viên'}
                      </td>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        {isCallingRow ? (
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontWeight: 600, color: 'var(--text-accent)', whiteSpace: 'nowrap' }}>
                            <Loader2 size={11} className="ops-spin" />
                            <span>Đang gọi...</span>
                          </span>
                        ) : (
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontWeight: 600, whiteSpace: 'nowrap' }}>
                            <StatusDot state={dotState} size={6} title={statusLabel} />
                            <span style={{ color: statusColor }}>{statusLabel}</span>
                          </span>
                        )}
                      </td>
                      <td className="ops-mono" style={{ color: 'var(--text-muted)', textTransform: 'uppercase', whiteSpace: 'nowrap' }}>{p.protocol || '—'}</td>
                      <td className="ops-mono" style={{ color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>{p.id}</td>
                      <td className="ops-mono" style={{ fontSize: 10.5, color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                        {p.online ? `${st?.videoCodec || 'H264High'} / ${st?.audioCodec || 'Opus'}` : '—'}
                      </td>
                      <td className="ops-mono ops-tabular" style={{ fontSize: 10.5, color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>{p.online ? resText : '—'}</td>
                      <td className="ops-mono ops-tabular" style={{ fontSize: 10.5, color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>{p.online ? fpsText : '—'}</td>
                      <td className="ops-mono ops-tabular" style={{ fontSize: 10.5, color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>{p.online ? brText : '—'}</td>
                      <td className="ops-mono ops-tabular" style={{ fontSize: 10.5, fontWeight: maxLoss != null && maxLoss >= 1 ? 700 : 500, color: p.online ? lossColor(maxLoss) : 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                        {p.online ? lossText : '—'}
                      </td>
                      <td className="ops-mono ops-tabular" style={{ fontSize: 10.5, color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                        {p.online ? `${st?.jitterMs ?? 0}ms / ${st?.channel || 'CH1'}` : '—'}
                      </td>
                      <ParticipantDurationCell anchorKey={`${conf?.id ?? ''}:${p.id}`} online={!!p.online} durationSec={dur} />
                      <td style={{ textAlign: 'center' }}>
                        {p.online && totalSlots > 0 && onQuickPlace ? (
                          <button
                            type="button"
                            className={cellIdx >= 0 ? 'ops-badge ops-badge--sky' : 'ops-btn ops-btn--xs ops-btn--ghost'}
                            style={{ cursor: 'pointer', padding: cellIdx >= 0 ? '1px 5px' : '0 4px', height: 20, fontSize: 10 }}
                            title="Ghim nhanh vào ô trên sân khấu"
                            onClick={(e) => {
                              e.stopPropagation();
                              const rect = e.currentTarget.getBoundingClientRect();
                              setPinMenu({ confId: currentConfId, pid: p.id, label: p.name || p.id, left: Math.max(8, rect.left - 90), top: rect.bottom + 4 });
                            }}
                          >
                            {cellIdx >= 0 ? `#${cellIdx + 1}` : <Pin size={10} />}
                          </button>
                        ) : cellIdx >= 0 ? (
                          <span className="ops-badge ops-badge--sky">#{cellIdx + 1}</span>
                        ) : (
                          <span style={{ color: 'var(--text-dim)' }}>—</span>
                        )}
                      </td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                          {!p.online ? (
                            isCallingRow ? (
                              <>
                                <button type="button" className="ops-btn ops-btn--xs ops-btn--sky-soft" style={{ height: 22, padding: '0 7px', opacity: 1, cursor: 'default' }} disabled>
                                  <Loader2 size={10} className="ops-spin" /> Đang gọi
                                </button>
                                {onCancelCalling && (
                                  <button
                                    type="button"
                                    className="ops-btn ops-btn--xs ops-btn--red-soft"
                                    style={{ height: 22, padding: '0 7px' }}
                                    title="Hủy cuộc gọi đang thực hiện"
                                    onClick={() => onCancelCalling(String(p.id))}
                                  >
                                    <X size={10} /> Hủy
                                  </button>
                                )}
                              </>
                            ) : (
                              <button type="button" className="ops-btn ops-btn--xs ops-btn--emerald-soft" style={{ height: 22, padding: '0 7px' }} disabled={!conf?.active || !!pendingPartIds[p.id]} onClick={() => void runAction('call', [p.id], true)}>
                                <RefreshCw size={10} className={pendingPartIds[p.id] ? 'ops-spin' : ''} /> Gọi lại
                              </button>
                            )
                          ) : (
                            <>
                              <button
                                type="button"
                                className="ops-icon-btn"
                                disabled={!!pendingPartIds[p.id]}
                                style={{
                                  ...styles.rowActBtn,
                                  ...(p.isLecturer
                                    ? {
                                        color: 'var(--badge-amber-text)',
                                        borderColor: 'var(--badge-amber-border)',
                                      }
                                    : undefined),
                                }}
                                title={p.isLecturer ? 'Bỏ Giảng viên' : 'Chỉ định Giảng viên'}
                                onClick={(e) => {
                                  e.currentTarget.blur();
                                  void runAction('lecturer', [p.id], !p.isLecturer);
                                }}
                              >
                                <Star size={12} color={p.isLecturer ? 'var(--status-warning)' : 'currentColor'} />
                              </button>
                              <button type="button" className="ops-icon-btn" disabled={!!pendingPartIds[p.id]} style={{ ...styles.rowActBtn, ...(!m.mic ? styles.rowActOff : {}) }} title={m.mic ? 'Tắt mic' : 'Bật mic'} onClick={() => void runAction('mic', [p.id], !m.mic)}>
                                {m.mic ? <Mic size={12} /> : <MicOff size={12} />}
                              </button>
                              <button type="button" className="ops-icon-btn" disabled={!!pendingPartIds[p.id]} style={{ ...styles.rowActBtn, ...(!m.camera ? styles.rowActOff : {}) }} title={m.camera ? 'Tắt camera' : 'Bật camera'} onClick={() => void runAction('camera', [p.id], !m.camera)}>
                                {m.camera ? <Video size={12} /> : <VideoOff size={12} />}
                              </button>
                              <button type="button" className="ops-icon-btn" disabled={!!pendingPartIds[p.id]} style={{ ...styles.rowActBtn, ...(!m.audioOut ? styles.rowActOff : {}) }} title={m.audioOut ? 'Tắt loa' : 'Bật loa'} onClick={() => void runAction('audioOut', [p.id], !m.audioOut)}>
                                {m.audioOut ? <Volume2 size={12} /> : <VolumeX size={12} />}
                              </button>
                              <button type="button" className="ops-icon-btn" disabled={!!pendingPartIds[p.id]} style={{ ...styles.rowActBtn, ...(!m.videoOut ? styles.rowActOff : {}) }} title={m.videoOut ? 'Tắt nhận hình' : 'Bật nhận hình'} onClick={() => void runAction('videoOut', [p.id], !m.videoOut)}>
                                {m.videoOut ? <Monitor size={12} /> : <MonitorOff size={12} />}
                              </button>
                              <button type="button" className="ops-btn ops-btn--xs ops-btn--red-soft" disabled={!!pendingPartIds[p.id]} style={styles.rowActBtn} title="Ngắt kết nối" onClick={() => void runAction('disconnect', [p.id], false)}>
                                <PhoneOff size={12} />
                              </button>
                            </>
                          )}
                          <button type="button" className="ops-icon-btn" disabled={!!pendingPartIds[p.id]} style={styles.rowActBtn} title="Xóa khỏi phòng" onClick={() => void runAction('remove', [p.id], false)}>
                            <Trash2 size={11} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {padBottom > 0 && (
                  <tr aria-hidden="true">
                    <td colSpan={15} style={{ height: padBottom, padding: 0, border: 'none' }} />
                  </tr>
                )}
              </>
            )}
          </tbody>
        </table>
      </div>

      {touchSheetPart && (
        <RmxModal
          title={touchSheetPart.name || touchSheetPart.id}
          ariaLabel={`Thao tác nhanh: ${touchSheetPart.name || touchSheetPart.id}`}
          width={380}
          closeOnBackdrop
          onClose={() => setTouchSheetPartId(null)}
          bodyStyle={{ padding: 12, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}
        >
          <button
            type="button"
            className="ops-btn ops-btn--primary"
            style={{ gridColumn: '1 / -1', minHeight: 42, justifyContent: 'center' }}
            onClick={() => {
              onTouchPick?.({
                kind: 'participant',
                id: touchSheetPart.id,
                conf: String(conf?.id || ''),
                label: touchSheetPart.name || touchSheetPart.id,
              });
              setTouchSheetPartId(null);
            }}
          >
            <LayoutGrid size={14} /> Chọn để đặt vào ô bố cục
          </button>

          {!touchSheetPart.online ? (
            <button
              type="button"
              className="ops-btn ops-btn--success"
              style={{ gridColumn: '1 / -1', minHeight: 42, justifyContent: 'center' }}
              disabled={!conf?.active}
              onClick={() => {
                onAction?.('call', [touchSheetPart.id], true);
                setTouchSheetPartId(null);
              }}
            >
              <RefreshCw size={14} /> Gọi lại điểm cầu
            </button>
          ) : (
            <>
              <button
                type="button"
                className={`ops-btn ${touchSheetPart.isLecturer ? 'ops-btn--amber' : ''}`}
                style={{ gridColumn: '1 / -1', minHeight: 40, justifyContent: 'center' }}
                onClick={() => {
                  onAction?.('lecturer', [touchSheetPart.id], !touchSheetPart.isLecturer);
                  setTouchSheetPartId(null);
                }}
              >
                <Star size={14} /> {touchSheetPart.isLecturer ? 'Bỏ Giảng viên' : 'Chỉ định Giảng viên'}
              </button>
              <button
                type="button"
                className={`ops-btn ${!touchSheetPart.media?.mic ? 'ops-btn--red-soft' : ''}`}
                style={{ minHeight: 40, justifyContent: 'center' }}
                onClick={() => {
                  onAction?.('mic', [touchSheetPart.id], !touchSheetPart.media?.mic);
                  setTouchSheetPartId(null);
                }}
              >
                {touchSheetPart.media?.mic ? <MicOff size={14} /> : <Mic size={14} />}
                {touchSheetPart.media?.mic ? 'Tắt Mic' : 'Bật Mic'}
              </button>
              <button
                type="button"
                className={`ops-btn ${!touchSheetPart.media?.camera ? 'ops-btn--red-soft' : ''}`}
                style={{ minHeight: 40, justifyContent: 'center' }}
                onClick={() => {
                  onAction?.('camera', [touchSheetPart.id], !touchSheetPart.media?.camera);
                  setTouchSheetPartId(null);
                }}
              >
                {touchSheetPart.media?.camera ? <VideoOff size={14} /> : <Video size={14} />}
                {touchSheetPart.media?.camera ? 'Tắt Cam' : 'Bật Cam'}
              </button>
              <button
                type="button"
                className={`ops-btn ${!touchSheetPart.media?.audioOut ? 'ops-btn--red-soft' : ''}`}
                style={{ minHeight: 40, justifyContent: 'center' }}
                onClick={() => {
                  onAction?.('audioOut', [touchSheetPart.id], !touchSheetPart.media?.audioOut);
                  setTouchSheetPartId(null);
                }}
              >
                {touchSheetPart.media?.audioOut ? <VolumeX size={14} /> : <Volume2 size={14} />}
                {touchSheetPart.media?.audioOut ? 'Tắt Loa' : 'Bật Loa'}
              </button>
              <button
                type="button"
                className={`ops-btn ${!touchSheetPart.media?.videoOut ? 'ops-btn--red-soft' : ''}`}
                style={{ minHeight: 40, justifyContent: 'center' }}
                onClick={() => {
                  onAction?.('videoOut', [touchSheetPart.id], !touchSheetPart.media?.videoOut);
                  setTouchSheetPartId(null);
                }}
              >
                {touchSheetPart.media?.videoOut ? <MonitorOff size={14} /> : <Monitor size={14} />}
                {touchSheetPart.media?.videoOut ? 'Tắt Hình' : 'Bật Hình'}
              </button>
              <button
                type="button"
                className="ops-btn ops-btn--danger"
                style={{ minHeight: 40, justifyContent: 'center' }}
                onClick={() => {
                  onAction?.('disconnect', [touchSheetPart.id], false);
                  setTouchSheetPartId(null);
                }}
              >
                <PhoneOff size={14} /> Ngắt kết nối
              </button>
            </>
          )}

          <button
            type="button"
            className="ops-btn ops-btn--red-soft"
            style={{ minHeight: 40, justifyContent: 'center', ...(touchSheetPart.online ? {} : { gridColumn: '1 / -1' }) }}
            onClick={() => {
              onAction?.('remove', [touchSheetPart.id], false);
              setTouchSheetPartId(null);
            }}
          >
            <Trash2 size={14} /> Xóa khỏi phòng
          </button>
        </RmxModal>
      )}

      {activePinMenu &&
        totalSlots > 0 &&
        createPortal(
          <div
            ref={pinMenuRef}
            className="ops-panel"
            style={{
              position: 'fixed',
              left: Math.min(activePinMenu.left, window.innerWidth - 210),
              top: Math.min(activePinMenu.top, window.innerHeight - 230),
              width: 200,
              maxHeight: 220,
              overflowY: 'auto',
              padding: 8,
              zIndex: Z_INDEX.popover,
              boxShadow: 'var(--shadow-popover)',
            }}
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--text-secondary)', marginBottom: 6, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              Ghim {activePinMenu.label} vào ô:
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 4 }}>
              {Array.from({ length: totalSlots }, (_, idx) => (
                <button
                  key={idx}
                  type="button"
                  className={`ops-btn ops-btn--xs${idx === 0 ? ' ops-btn--sky-soft' : ''}`}
                  style={{ justifyContent: 'center', fontWeight: 700 }}
                  onClick={() => {
                    onQuickPlace?.(idx, activePinMenu.pid, activePinMenu.label);
                    setPinMenu(null);
                  }}
                >
                  #{idx + 1}
                </button>
              ))}
            </div>
          </div>,
          document.body
        )}

      {confirmDisconnect && (
        <ConfirmDialog
          title="Ngắt kết nối hàng loạt"
          message={`Bạn có chắc muốn ngắt kết nối ${selectedOnlineIds.length} điểm cầu đang kết nối khỏi phòng họp?`}
          confirmLabel="Ngắt kết nối"
          danger
          onCancel={() => setConfirmDisconnect(false)}
          onConfirm={() => {
            setConfirmDisconnect(false);
            onAction?.('disconnect', selectedOnlineIds, false);
          }}
        />
      )}
      {propsPart && (
        <RmxModal
          title={`Thông số kênh truyền · ${propsPart.name || propsPart.id}`}
          ariaLabel="Thông số kênh truyền"
          width={440}
          onClose={() => setPropsPart(null)}
          bodyStyle={{ padding: 14, display: 'grid', gridTemplateColumns: '140px 1fr', gap: '6px 10px', fontSize: 12 }}
          footer={
            <button type="button" className="ops-btn ops-btn--sm" onClick={() => setPropsPart(null)}>
              Đóng
            </button>
          }
        >
          <span style={{ color: 'var(--text-muted)' }}>ID / Số:</span>
          <span className="ops-mono">{propsPart.id}</span>
          <span style={{ color: 'var(--text-muted)' }}>Giao thức:</span>
          <span className="ops-mono">{propsPart.protocol || 'SIP'}</span>
          <span style={{ color: 'var(--text-muted)' }}>Video Codec:</span>
          <span className="ops-mono">{propsPart.stats?.videoCodec || 'H264High'}</span>
          <span style={{ color: 'var(--text-muted)' }}>Audio Codec:</span>
          <span className="ops-mono">{propsPart.stats?.audioCodec || 'Opus'}</span>
          <span style={{ color: 'var(--text-muted)' }}>Độ phân giải RX / TX:</span>
          <span className="ops-mono">{propsPart.stats?.rxResolution || '—'} / {propsPart.stats?.txResolution || '—'}</span>
          <span style={{ color: 'var(--text-muted)' }}>Bitrate RX / TX:</span>
          <span className="ops-mono">{fmtKbps(propsPart.stats?.rxBitrate)} / {fmtKbps(propsPart.stats?.txBitrate)}</span>
          <span style={{ color: 'var(--text-muted)' }}>Mất gói (Loss):</span>
          <span className="ops-mono">{propsPart.stats?.rxLossPct ?? 0}% / {propsPart.stats?.txLossPct ?? 0}%</span>
          <span style={{ color: 'var(--text-muted)' }}>Jitter / Kênh (CH):</span>
          <span className="ops-mono">{propsPart.stats?.jitterMs ?? 0} ms / {propsPart.stats?.channel || 'CH1'}</span>
        </RmxModal>
      )}
      <ContextMenu open={menuState.open} x={menuState.x} y={menuState.y} items={menuState.items} onClose={closeMenu} />
    </div>
  );
};

export const ParticipantGroupPanel = memo(ParticipantGroupPanelComponent);

const styles: Record<string, CSSProperties> = {
  wrap: { display: 'flex', flexDirection: 'column', gap: 6 },
  toolbar: { display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  iconGroup: { display: 'inline-flex', alignItems: 'center', gap: 2 },
  actBtn: { width: 21, height: 21, padding: 0 },
  selectDrop: {
    position: 'fixed',
    minWidth: 215,
    padding: 5,
    zIndex: Z_INDEX.popover,
    display: 'flex',
    flexDirection: 'column',
    gap: 1,
  },
  dropItem: {
    width: '100%',
    padding: '6px 9px',
    border: 'none',
    borderRadius: 'var(--radius-sm)',
    background: 'transparent',
    color: 'var(--text-primary)',
    fontSize: 12,
    fontWeight: 600,
    textAlign: 'left',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 14,
    cursor: 'pointer',
  },
  dropCount: {
    fontSize: 11,
    fontWeight: 700,
    color: 'var(--text-muted)',
  },
  transferBar: { display: 'flex', alignItems: 'center', gap: 8, padding: '6px 10px', flexWrap: 'wrap' },
  rowActBtn: { width: 21, height: 21, padding: 0 },
  rowActOff: {
    backgroundColor: 'var(--badge-red-bg)',
    borderColor: 'var(--badge-red-border)',
    color: 'var(--badge-red-text)',
  },
};
