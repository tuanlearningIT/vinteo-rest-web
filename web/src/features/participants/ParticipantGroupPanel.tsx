import {
  memo,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type FC,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
  type SetStateAction,
} from 'react';
import { Loader2, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { ContextMenu, useContextMenu } from '@/components/context-menu';
import { buildParticipantMenuItems } from '@/components/context-menu/contextMenuActions';
import { getCurrentUiZoom } from '@/constants/layout';
import type { ConferenceSummary, DragPayload, ParticipantInfo } from '@/types/vinteo';
import {
  canonicalCallTargetId,
  computeParticipantStats,
  filterAndSortParticipants,
  isEphemeralBrowserParticipant,
  type ParticipantFilterMode,
} from '@/utils/participantList';
import {
  computeVirtualWindow,
  participantGroupStyles as styles,
  stripProtoPrefix,
  VIRTUAL_OVERSCAN,
  VIRTUAL_ROW_HEIGHT,
  VIRTUAL_THRESHOLD,
} from './participantGroupStyles';
import { ParticipantOverlays, type ActivePinMenuState } from './ParticipantOverlays';
import { ParticipantRow } from './ParticipantTableRow';
import { ParticipantToolbar } from './ParticipantToolbar';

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
  pinnedCells?: Array<string | null>;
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
  onOpenAdvanced?: (p: ParticipantInfo) => void;
  onShowTiter?: (p: ParticipantInfo) => void;
  searchInputRef?: RefObject<HTMLInputElement | null>;
}

const EMPTY_CALLING: CallingTargetInfo[] = [];
const EMPTY_CELLS: Array<string | null> = [];

const ParticipantGroupPanelComponent: FC<ParticipantGroupPanelProps> = ({
  conf,
  confs,
  parts,
  callingTargets = EMPTY_CALLING,
  onCancelCalling,
  cells = EMPTY_CELLS,
  pinnedCells = EMPTY_CELLS,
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
  onOpenAdvanced,
  onShowTiter,
  searchInputRef,
}) => {
  const { t } = useTranslation();
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [filter, setFilter] = useState<ParticipantFilterMode>('all');
  const [pinMenu, setPinMenu] = useState<ActivePinMenuState | null>(null);
  const [targetConf, setTargetConf] = useState<{ confId: string; targetId: string } | null>(null);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const [touchSheetPartId, setTouchSheetPartId] = useState<string | null>(null);
  const [batchBusy, setBatchBusy] = useState(false);
  const [pendingPartActions, setPendingPartActions] = useState<Record<string, string>>({});
  const lastClickedIdRef = useRef<string | null>(null);

  const touchSheetPart = useMemo(
    () => (touchSheetPartId ? parts.find((p) => p.id === touchSheetPartId) ?? null : null),
    [parts, touchSheetPartId]
  );

  const pinMenuRef = useRef<HTMLDivElement | null>(null);
  const headCheckRef = useRef<HTMLInputElement | null>(null);
  const tableWrapRef = useRef<HTMLDivElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const holdStartRef = useRef<{ x: number; y: number } | null>(null);
  const holdFiredRef = useRef(false);

  const effectiveFilter = filter === 'selected' && selParts.length === 0 ? 'all' : filter;
  const scrollKey = `${conf?.id ?? ''}|${effectiveFilter}|${deferredSearch}`;
  const [viewportH, setViewportH] = useState(420);
  const [windowState, setWindowState] = useState<{ key: string; start: number; end: number }>({
    key: '',
    start: 0,
    end: 40,
  });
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
    if (selParts.length === 0) return;
    const ids = new Set(parts.map((p) => p.id));
    setSelParts((cur) => {
      const next = cur.filter((id) => ids.has(id));
      return next.length === cur.length ? cur : next;
    });
  }, [parts, selParts.length, setSelParts]);

  const rowHeight = touchMode ? 52 : VIRTUAL_ROW_HEIGHT;
  const viewportHRef = useRef(viewportH);
  const visibleLenRef = useRef(0);
  const scrollKeyRef = useRef(scrollKey);

  useEffect(() => {
    const el = tableWrapRef.current;
    if (!el) return;
    const updateH = () => {
      const h = Math.round(el.clientHeight || 420);
      setViewportH((prev) => (Math.abs(prev - h) >= 4 ? h : prev));
    };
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
      const el = tableWrapRef.current;
      if (!el) return;
      const next = computeVirtualWindow(el.scrollTop, viewportHRef.current, visibleLenRef.current, rowHeight);
      const curKey = scrollKeyRef.current;
      setWindowState((prev) =>
        prev.key === curKey && prev.start === next.start && prev.end === next.end
          ? prev
          : { key: curKey, start: next.start, end: next.end }
      );
    });
  }, [rowHeight]);

  const callingSet = useMemo(() => {
    const s = new Set<string>();
    for (const t of callingTargets) {
      const id = String(t.id);
      s.add(id);
      s.add(stripProtoPrefix(id));
      s.add(canonicalCallTargetId(id));
    }
    return s;
  }, [callingTargets]);

  const optimisticCallingRows = useMemo(() => {
    if (callingTargets.length === 0) return callingTargets;
    const existingIds = new Set<string>();
    for (const p of parts) {
      if (isEphemeralBrowserParticipant(p)) continue;
      const id = String(p.id);
      existingIds.add(id);
      existingIds.add(stripProtoPrefix(id));
      existingIds.add(canonicalCallTargetId(id));
    }
    return callingTargets.filter((t) => {
      const id = String(t.id);
      return (
        !existingIds.has(id) &&
        !existingIds.has(stripProtoPrefix(id)) &&
        !existingIds.has(canonicalCallTargetId(id))
      );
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
  const pinnedCellIdxMap = useMemo(() => {
    const m = new Map<string, number>();
    pinnedCells.forEach((cid, i) => {
      if (cid && !m.has(cid)) m.set(cid, i);
    });
    return m;
  }, [pinnedCells]);

  const stats = useMemo(() => computeParticipantStats(parts, cellIdxMap), [parts, cellIdxMap]);
  const filterSelSet = effectiveFilter === 'selected' ? selSet : null;

  const visible = useMemo(
    () =>
      filterAndSortParticipants(parts, {
        filter: effectiveFilter,
        search: deferredSearch,
        filterSelSet,
        cellIdxMap,
      }),
    [parts, effectiveFilter, deferredSearch, filterSelSet, cellIdxMap]
  );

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

  // Refs for stable row callbacks so memo(ParticipantRow) never busts on SSE ticks
  const partsRef = useRef(parts);
  const visibleIdsRef = useRef(visibleIds);
  const selSetRef = useRef(selSet);
  const selPartsRef = useRef(selParts);
  const cellIdxMapRef = useRef(cellIdxMap);
  const pinnedCellIdxMapRef = useRef(pinnedCellIdxMap);
  const cellsRef = useRef(cells);
  const pinnedCellsRef = useRef(pinnedCells);
  const totalSlotsRef = useRef(totalSlots);
  const currentConfIdRef = useRef(currentConfId);

  useEffect(() => {
    partsRef.current = parts;
    visibleIdsRef.current = visibleIds;
    selSetRef.current = selSet;
    selPartsRef.current = selParts;
    cellIdxMapRef.current = cellIdxMap;
    pinnedCellIdxMapRef.current = pinnedCellIdxMap;
    cellsRef.current = cells;
    pinnedCellsRef.current = pinnedCells;
    totalSlotsRef.current = totalSlots;
    currentConfIdRef.current = currentConfId;
    viewportHRef.current = viewportH;
    visibleLenRef.current = visible.length;
    scrollKeyRef.current = scrollKey;
  }, [
    parts,
    visibleIds,
    selSet,
    selParts,
    cellIdxMap,
    pinnedCellIdxMap,
    cells,
    pinnedCells,
    totalSlots,
    currentConfId,
    viewportH,
    visible.length,
    scrollKey,
  ]);

  const toggleAll = () => {
    if (allChecked) setSelParts((cur) => cur.filter((id) => !visibleIdSet.has(id)));
    else setSelParts((cur) => [...new Set([...cur, ...visibleIds])]);
  };

  const toggleOne = useCallback(
    (id: string, shiftKey = false) => {
      if (shiftKey && lastClickedIdRef.current && lastClickedIdRef.current !== id) {
        const curVisibleIds = visibleIdsRef.current;
        const a = curVisibleIds.indexOf(lastClickedIdRef.current);
        const b = curVisibleIds.indexOf(id);
        if (a >= 0 && b >= 0) {
          const [lo, hi] = a < b ? [a, b] : [b, a];
          const range = curVisibleIds.slice(lo, hi + 1);
          setSelParts((cur) => [...new Set([...cur, ...range])]);
          lastClickedIdRef.current = id;
          return;
        }
      }
      lastClickedIdRef.current = id;
      setSelParts((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
    },
    [setSelParts]
  );

  const { selectedOnlineIds, selectedOfflineIds } = useMemo(() => {
    if (!selParts.length) return { selectedOnlineIds: [] as string[], selectedOfflineIds: [] as string[] };
    const onlineSet = new Set<string>();
    for (let i = 0; i < parts.length; i++) {
      if (parts[i].online) onlineSet.add(parts[i].id);
    }
    const onlineIds: string[] = [];
    const offlineIds: string[] = [];
    for (let i = 0; i < selParts.length; i++) {
      const id = selParts[i];
      if (onlineSet.has(id)) onlineIds.push(id);
      else offlineIds.push(id);
    }
    return { selectedOnlineIds: onlineIds, selectedOfflineIds: offlineIds };
  }, [parts, selParts]);

  const disconnectedIds = useMemo(() => parts.filter((p) => !p.online).map((p) => p.id), [parts]);
  const otherConfs = useMemo(() => confs.filter((c) => String(c.id) !== String(conf?.id)), [confs, conf?.id]);
  const activeTargetConf =
    targetConf && targetConf.confId === currentConfId && otherConfs.some((o) => String(o.id) === targetConf.targetId)
      ? targetConf.targetId
      : '';

  const runAction = useCallback(
    async (action: string, ids: string[], on?: boolean, isBatch = false) => {
      if (!onAction || ids.length === 0) return;
      if (isBatch) setBatchBusy(true);
      setPendingPartActions((cur) => {
        const next = { ...cur };
        for (const id of ids) next[id] = action;
        return next;
      });
      try {
        await onAction(action, ids, on);
      } finally {
        if (isBatch) setBatchBusy(false);
        setPendingPartActions((cur) => {
          const next = { ...cur };
          for (const id of ids) {
            if (next[id] === action) delete next[id];
          }
          return next;
        });
      }
    },
    [onAction]
  );

  const handleRowAction = useCallback(
    (action: string, ids: string[], on?: boolean) => {
      void runAction(action, ids, on, false);
    },
    [runAction]
  );

  const handleRowContextMenu = useCallback(
    (e: ReactMouseEvent<HTMLTableRowElement>, p: ParticipantInfo, isSel: boolean) => {
      const targetRows =
        isSel && selPartsRef.current.length > 0
          ? partsRef.current.filter((item) => selSetRef.current.has(item.id))
          : [p];
      if (!isSel) setSelParts([p.id]);
      const targetIds = targetRows.map((item) => item.id);
      const pinnedIds = new Set(Array.from(pinnedCellIdxMapRef.current.keys()));
      openMenu(
        e,
        buildParticipantMenuItems(targetRows, pinnedIds, {
          canStagePin: totalSlotsRef.current > 0 && !!onQuickPlace,
          onCall: () => void runAction('call', targetIds, true, targetIds.length > 1),
          onDisconnect: () => void runAction('disconnect', targetIds, false, targetIds.length > 1),
          onRemove: () => void runAction('remove', targetIds, false, targetIds.length > 1),
          onMic: (on) => onAction?.('mic', targetIds, on),
          onBlockMic: (blocked) => onAction?.('blockMic', targetIds, blocked),
          onCamera: (on) => onAction?.('camera', targetIds, on),
          onSetLecturer: (on) => onAction?.('lecturer', [targetIds[0]], on),
          onPresentation: (on) => onAction?.(on ? 'giveFloor' : 'stopPresentation', [targetIds[0]], on),
          onSetRole: (role) => {
            const roleIds = targetRows
              .filter((r) => r.online && (role === 'chair' ? !(r.role === 'chair' || r.isModerator) : r.role === 'chair' || r.isModerator))
              .map((r) => r.id);
            onAction?.('role', roleIds.length ? roleIds : targetIds, role === 'chair');
          },
          onPinToStage: () => {
            const curSlots = totalSlotsRef.current;
            const curPinned = pinnedCellsRef.current;
            const freeIdx = Array.from({ length: curSlots }, (_, idx) => idx).find((idx) => !curPinned[idx]);
            onQuickPlace?.(freeIdx ?? 0, p.id, p.name || p.id);
          },
          onUnpinFromStage: () => {
            targetRows.forEach((row) => {
              const idx = pinnedCellIdxMapRef.current.get(row.id);
              if (idx != null) onClearCell?.(idx);
            });
          },
          onToggleHidden: (hide) => onAction?.(hide ? 'hide' : 'show', targetIds, hide),
          onShowTiter: onShowTiter ? () => onShowTiter(p) : undefined,
          onOpenAdvanced: onOpenAdvanced ? () => onOpenAdvanced(p) : undefined,
          onViewProperties: () => setPropsPart(p),
        })
      );
    },
    [onAction, onClearCell, onOpenAdvanced, onQuickPlace, onShowTiter, openMenu, runAction, setSelParts]
  );

  const handleRowPointerDown = useCallback(
    (e: ReactPointerEvent<HTMLTableRowElement>, pid: string) => {
      if (!touchMode) return;
      const el = e.target as HTMLElement | null;
      if (el?.closest('button, input, a, select')) return;
      holdFiredRef.current = false;
      holdStartRef.current = { x: e.clientX, y: e.clientY };
      if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
      holdTimerRef.current = setTimeout(() => {
        holdFiredRef.current = true;
        setTouchSheetPartId(pid);
      }, 450);
    },
    [touchMode]
  );

  const handleRowPointerMove = useCallback(
    (e: ReactPointerEvent<HTMLTableRowElement>) => {
      if (!holdStartRef.current) return;
      if (Math.hypot(e.clientX - holdStartRef.current.x, e.clientY - holdStartRef.current.y) > 10) {
        cancelHold();
      }
    },
    [cancelHold]
  );

  const handleRowClick = useCallback(
    (e: ReactMouseEvent<HTMLTableRowElement>, p: ParticipantInfo, isTouchPicked: boolean) => {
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
        onTouchPick?.({ kind: 'participant', id: p.id, conf: currentConfIdRef.current, label: p.name || p.id });
      }
    },
    [onTouchPick, toggleOne, touchMode]
  );

  const handleOpenPinMenu = useCallback((pid: string, label: string, rect: DOMRect) => {
    setPinMenu((cur) => {
      if (cur && cur.confId === currentConfIdRef.current && cur.pid === pid) return null;
      const zoom = getCurrentUiZoom();
      const vw = window.innerWidth / zoom;
      const vh = window.innerHeight / zoom;
      const left = rect.left / zoom;
      const top = rect.top / zoom;
      const bottom = rect.bottom / zoom;
      const menuW = Math.min(210, Math.max(150, vw - 16));
      const clampedLeft = Math.round(Math.max(8, Math.min(left - 90, vw - menuW - 8)));
      const clampedTop = Math.round(
        vh - bottom < 180 && top > vh - bottom
          ? Math.max(8, top - 160)
          : Math.min(bottom + 4, Math.max(8, vh - 220))
      );
      return {
        confId: currentConfIdRef.current,
        pid,
        label,
        left: clampedLeft,
        top: clampedTop,
      };
    });
  }, []);

  const batchAct = useCallback(
    (action: string, on: boolean) => {
      if (batchBusy) return;
      if (action === 'call') {
        if (selectedOfflineIds.length === 0) return;
        void runAction('call', selectedOfflineIds, true, true);
        return;
      }
      if (selectedOnlineIds.length === 0) return;
      if (action === 'disconnect') {
        setConfirmDisconnect(true);
        return;
      }
      void runAction(action, selectedOnlineIds, on, true);
    },
    [batchBusy, runAction, selectedOfflineIds, selectedOnlineIds]
  );

  const quickSelect = useCallback(
    (mode: string) => {
      const curParts = partsRef.current;
      if (mode === 'all') setSelParts(visibleIdsRef.current);
      else if (mode === 'connected') setSelParts(curParts.filter((p) => p.online).map((p) => p.id));
      else if (mode === 'disconnected') setSelParts(curParts.filter((p) => !p.online).map((p) => p.id));
      else if (mode === 'muted') setSelParts(curParts.filter((p) => p.online && !p.media?.mic).map((p) => p.id));
      else if (mode === 'unmuted') setSelParts(curParts.filter((p) => p.online && p.media?.mic).map((p) => p.id));
      else if (mode === 'invert') setSelParts(curParts.filter((p) => !selSetRef.current.has(p.id)).map((p) => p.id));
      else if (mode === 'clear') setSelParts([]);
    },
    [setSelParts]
  );

  const handleClearSelection = useCallback(() => setSelParts([]), [setSelParts]);
  const handleRedialAll = useCallback(
    () => void runAction('call', disconnectedIds, true, true),
    [disconnectedIds, runAction]
  );
  const handleChangeTargetConf = useCallback(
    (targetId: string) => setTargetConf(targetId ? { confId: currentConfId, targetId } : null),
    [currentConfId]
  );
  const handleMoveSelected = useCallback(() => {
    if (!activeTargetConf) return;
    onMove?.(activeTargetConf, selectedOnlineIds);
    setTargetConf(null);
  }, [activeTargetConf, onMove, selectedOnlineIds]);

  // Quantized virtualization window for >30 rows (0 re-renders on horizontal scroll, preserves zebra-stripe parity)
  const isVirtualized = visible.length > VIRTUAL_THRESHOLD;
  const activeWin =
    isVirtualized && windowState.key === scrollKey
      ? windowState
      : computeVirtualWindow(0, viewportH, visible.length, rowHeight);
  const startIdx = isVirtualized ? Math.min(activeWin.start, visible.length) : 0;
  const endIdx = isVirtualized
    ? Math.min(Math.max(activeWin.end, startIdx + Math.ceil(viewportH / rowHeight) + VIRTUAL_OVERSCAN), visible.length)
    : visible.length;
  const sliced = isVirtualized ? visible.slice(startIdx, endIdx) : visible;
  const padTop = isVirtualized ? startIdx * rowHeight : 0;
  const padBottom = isVirtualized ? Math.max(0, (visible.length - endIdx) * rowHeight) : 0;
  const confActive = !!conf?.active;
  const hasQuickPlace = !!onQuickPlace;

  return (
    <div style={styles.wrap}>
      <ParticipantToolbar
        visibleCount={visible.length}
        totalPartsCount={parts.length}
        stats={stats}
        selCount={selParts.length}
        selectedOnlineCount={selectedOnlineIds.length}
        selectedOfflineCount={selectedOfflineIds.length}
        disconnectedCount={disconnectedIds.length}
        confActive={confActive}
        batchBusy={batchBusy}
        search={search}
        onSearchChange={setSearch}
        effectiveFilter={effectiveFilter}
        onSelectFilter={setFilter}
        onQuickSelect={quickSelect}
        onClearSelection={handleClearSelection}
        onBatchAction={batchAct}
        onRedialAllDisconnected={handleRedialAll}
        otherConfs={otherConfs}
        activeTargetConf={activeTargetConf}
        onChangeTargetConf={handleChangeTargetConf}
        onMoveSelected={handleMoveSelected}
        searchInputRef={searchInputRef}
      />

      <div
        ref={tableWrapRef}
        className="rmx-table-wrap"
        style={{ flex: 1, minHeight: 0, overflow: 'auto' }}
        onScroll={isVirtualized ? handleTableScroll : undefined}
      >
        <table className="rmx-table rmx-grid rmx-table--vrow-participants">
          <thead>
            <tr>
              <th style={{ width: 28, textAlign: 'center' }}>
                <input ref={headCheckRef} type="checkbox" checked={allChecked} onChange={toggleAll} aria-label={t('participants.selectAllAria')} />
              </th>
              <th>{t('participants.colName')}</th>
              <th>{t('participants.colRole')}</th>
              <th>{t('participants.colStatus')}</th>
              <th>{t('participants.colProtocol')}</th>
              <th>{t('participants.colNumber')}</th>
              <th>{t('participants.colCodec')}</th>
              <th>{t('participants.colResolution')}</th>
              <th>{t('participants.colFps')}</th>
              <th>{t('participants.colBitrate')}</th>
              <th>{t('participants.colLoss')}</th>
              <th>{t('participants.colJitter')}</th>
              <th style={{ width: 72, minWidth: 72 }}>{t('participants.colDuration')}</th>
              <th style={{ textAlign: 'center' }}>{t('participants.colSlot')}</th>
              <th style={{ textAlign: 'right' }}>{t('participants.colActions')}</th>
            </tr>
          </thead>
          <tbody>
            {visible.length === 0 && optimisticCallingRows.length === 0 ? (
              <tr>
                <td colSpan={15} style={{ padding: '18px 10px', textAlign: 'center', color: 'var(--text-muted)' }}>
                  {parts.length === 0 ? t('participants.emptyRoom') : t('participants.emptySearch')}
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
                        <Loader2 size={11} color="var(--icon-sky)" className="ops-spin" />
                        <span>{t('participants.callingStatus')}</span>
                      </span>
                    </td>
                    <td className="ops-mono" style={{ color: 'var(--text-muted)', textTransform: 'uppercase', whiteSpace: 'nowrap' }}>
                      {c.protocol || 'SIP'}
                    </td>
                    <td className="ops-mono" style={{ color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>
                      {c.id}
                    </td>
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
                          title={t('participants.cancelCallTitle')}
                          onClick={() => onCancelCalling(c.id)}
                        >
                          <X size={10} /> {t('common.cancel')}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
                {padTop > 0 && (
                  <tr aria-hidden="true" className="rmx-virtual-spacer-row">
                    <td
                      colSpan={15}
                      className="rmx-virtual-skeleton"
                      style={{ height: padTop, ['--rmx-skel-row-h' as string]: `${rowHeight}px` }}
                    />
                  </tr>
                )}
                {sliced.map((p) => {
                  const isSel = selSet.has(p.id);
                  const cellIdx = cellIdxMap.get(p.id) ?? -1;
                  const isPinnedCell = pinnedCellIdxMap.has(p.id);
                  const isTouchPicked = touchMode && touchPick?.kind === 'participant' && touchPick.id === p.id;
                  const isCallingRow =
                    !p.online &&
                    (callingSet.has(String(p.id)) ||
                      callingSet.has(stripProtoPrefix(String(p.id))) ||
                      callingSet.has(canonicalCallTargetId(String(p.id))));
                  return (
                    <ParticipantRow
                      key={p.id}
                      p={p}
                      confId={currentConfId}
                      confActive={confActive}
                      isSel={isSel}
                      cellIdx={cellIdx}
                      isPinnedCell={isPinnedCell}
                      totalSlots={totalSlots}
                      hasQuickPlace={hasQuickPlace}
                      isTouchPicked={isTouchPicked}
                      isCallingRow={isCallingRow}
                      pendingAction={pendingPartActions[p.id]}
                      isPending={!!pendingPartActions[p.id]}
                      touchMode={touchMode}
                      onToggleOne={toggleOne}
                      onRowContextMenu={handleRowContextMenu}
                      onRowPointerDown={handleRowPointerDown}
                      onRowPointerMove={handleRowPointerMove}
                      onRowPointerCancel={cancelHold}
                      onRowClick={handleRowClick}
                      onOpenPinMenu={handleOpenPinMenu}
                      onRowAction={handleRowAction}
                      onCancelCalling={onCancelCalling}
                      onOpenAdvanced={onOpenAdvanced}
                    />
                  );
                })}
                {padBottom > 0 && (
                  <tr aria-hidden="true" className="rmx-virtual-spacer-row">
                    <td
                      colSpan={15}
                      className="rmx-virtual-skeleton"
                      style={{ height: padBottom, ['--rmx-skel-row-h' as string]: `${rowHeight}px` }}
                    />
                  </tr>
                )}
              </>
            )}
          </tbody>
        </table>
      </div>

      <ParticipantOverlays
        currentConfId={currentConfId}
        confActive={confActive}
        totalSlots={totalSlots}
        touchSheetPart={touchSheetPart}
        onCloseTouchSheet={() => setTouchSheetPartId(null)}
        onTouchPick={onTouchPick}
        onAction={onAction}
        onOpenAdvanced={onOpenAdvanced}
        activePinMenu={activePinMenu}
        pinMenuRef={pinMenuRef}
        onQuickPlace={onQuickPlace}
        onClosePinMenu={() => setPinMenu(null)}
        confirmDisconnect={confirmDisconnect}
        selectedOnlineIds={selectedOnlineIds}
        onCancelDisconnect={() => setConfirmDisconnect(false)}
        onConfirmDisconnect={() => {
          setConfirmDisconnect(false);
          void runAction('disconnect', selectedOnlineIds, false, true);
        }}
        propsPart={propsPart}
        onClosePropsPart={() => setPropsPart(null)}
      />

      <ContextMenu open={menuState.open} x={menuState.x} y={menuState.y} items={menuState.items} onClose={closeMenu} />
    </div>
  );
};

export const ParticipantGroupPanel = memo(ParticipantGroupPanelComponent);
