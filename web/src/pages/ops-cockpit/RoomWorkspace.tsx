import {
  memo,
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
import { Hand, PhoneOutgoing, SlidersHorizontal, Users, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { opsApi, type LockConferenceOptions } from '@/services/opsApi';
import { Z_INDEX } from '@/styles/zIndex';
import { usePaneHeight } from '@/hooks';
import { BannerPanel, RaiseHandBar } from '@/features/operations';
import { ParticipantGroupPanel } from '@/features/participants';
import { SlotStageView } from '@/features/stage';
import {
  MOSAICS,
  STAGE_RESIZE_BOUNDS,
  STORAGE_KEYS,
  type ConferenceDetail,
  type ConferenceGroupNode,
  type ConferenceMediaConfig,
  type ConferenceSummary,
  type DirectoryEntry,
  type DragPayload,
  type ParticipantInfo,
  type SharedAddressbook,
  type TemplateItem,
} from '@/types/vinteo';
import { allowDrop, clearDrag, getDrag, hasGroupDragPayload, hasInviteDragPayload } from '@/utils/dnd';
import { resolveStageSlots } from '@/utils/participantList';
import { RoomCommandStrip, type PendingRoomCmd, type WorkspaceMode } from './RoomCommandStrip';
import { RoomModals } from './RoomModals';
import { stripProtoPrefix, useRoomCallingState } from './useRoomCallingState';

export interface RoomWorkspaceActions {
  startStop: (on: boolean) => Promise<void>;
  lockConference?: (lockedOrOpts: boolean | LockConferenceOptions) => Promise<void>;
  muteGuests?: (on: boolean) => Promise<void>;
  updateMediaConfig?: (cfg: ConferenceMediaConfig) => Promise<void>;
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
  directory: DirectoryEntry[];
  groups: ConferenceGroupNode[];
  onGroupsChanged: () => Promise<void>;
  sharedAddressbook: SharedAddressbook;
  templates: TemplateItem[];
  touchMode?: boolean;
  backgroundUrl?: string;
  rightOpen: boolean;
  onToggleRight: () => void;
  actions: RoomWorkspaceActions;
  run: <T>(label: string, fn: () => Promise<T>) => Promise<T | null>;
  say: (msg: string, level?: 'info' | 'warn' | 'error') => void;
}

const RoomWorkspaceComponent: FC<RoomWorkspaceProps> = ({
  mcuId,
  confs,
  activeConfId,
  conf,
  detail,
  parts,
  directory,
  groups,
  sharedAddressbook,
  touchMode = false,
  backgroundUrl,
  rightOpen,
  actions,
  say,
}) => {
  const { t } = useTranslation();
  const [selState, setSelState] = useState<{ confId: string; ids: string[] }>({ confId: '', ids: [] });
  const selParts = selState.confId === activeConfId ? selState.ids : [];
  const setSelParts: Dispatch<SetStateAction<string[]>> = useCallback(
    (updater) => {
      setSelState((prev) => {
        const cur = prev.confId === activeConfId ? prev.ids : [];
        const next = typeof updater === 'function' ? updater(cur) : updater;
        if (prev.confId === activeConfId && next === prev.ids) return prev;
        return { confId: activeConfId, ids: next };
      });
    },
    [activeConfId]
  );

  const [workspaceMode, setWorkspaceMode] = useState<WorkspaceMode>('balanced');
  const { height: stageHeight, reset: resetStageHeight, onPointerDown: onStageResizeDown } = usePaneHeight(
    STORAGE_KEYS.stageHeight,
    STAGE_RESIZE_BOUNDS
  );
  const [workbenchTab, setWorkbenchTab] = useState<'participants' | 'ops'>('participants');

  // Lock & PIN Modal state (Vinteo 2.42.4 openConference + pin + allowAnonymousCalls)
  const [lockModalOpen, setLockModalOpen] = useState(false);
  const [lockOpenConf, setLockOpenConf] = useState(true);
  const [lockPin, setLockPin] = useState('');
  const [lockAllowAnon, setLockAllowAnon] = useState(true);

  const [advancedPartId, setAdvancedPartId] = useState<string | null>(null);
  const [confirmEndConf, setConfirmEndConf] = useState<string | null>(null);
  const [pendingCmd, setPendingCmd] = useState<PendingRoomCmd>(null);
  const [dropKind, setDropKind] = useState<'endpoint' | 'group' | null>(null);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [touchPickState, setTouchPickState] = useState<{ confId: string; payload: DragPayload | null }>({
    confId: '',
    payload: null,
  });

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const centerRef = useRef<HTMLDivElement | null>(null);

  const detailConf = detail?.conference;
  const effectiveConf = useMemo(
    () => (detailConf ? ({ ...conf, ...detailConf } as ConferenceSummary) : conf),
    [conf, detailConf]
  );

  const confirmEnd = confirmEndConf === activeConfId;
  const setConfirmEnd = useCallback(
    (on: boolean) => setConfirmEndConf(on ? activeConfId : null),
    [activeConfId]
  );

  const touchPick = touchMode && touchPickState.confId === activeConfId ? touchPickState.payload : null;
  const setTouchPick = useCallback(
    (payload: DragPayload | null) => setTouchPickState({ confId: activeConfId, payload }),
    [activeConfId]
  );

  const {
    partsRef,
    activeCallingTargets,
    activeCallingIds,
    activeCallingIdsRef,
    markCalling,
    cancelCalling,
    queuePendingPin,
  } = useRoomCallingState({
    mcuId,
    activeConfId,
    effectiveConf,
    detail,
    parts,
    directory,
    sharedAddressbook,
    place: actions.place,
  });

  const openLockModal = useCallback(() => {
    const c = effectiveConf;
    const locked = !!(c?.locked || c?.openConference === false);
    setLockOpenConf(!locked);
    setLockPin(c?.pin ?? '');
    setLockAllowAnon(c?.allowAnonymousCalls !== false);
    setLockModalOpen(true);
  }, [effectiveConf]);

  const runCmd = useCallback(
    async (kind: Exclude<PendingRoomCmd, null>, fn?: () => Promise<void> | void) => {
      if (!fn || pendingCmd) return;
      setPendingCmd(kind);
      try {
        await fn();
      } finally {
        setPendingCmd((cur) => (cur === kind ? null : cur));
      }
    },
    [pendingCmd]
  );

  useEffect(() => {
    const onOpenConfig = () => {
      setWorkspaceMode((m) => (m === 'stage' ? 'balanced' : m));
      setWorkbenchTab('ops');
    };
    window.addEventListener('ops:open-room-config', onOpenConfig);
    return () => window.removeEventListener('ops:open-room-config', onOpenConfig);
  }, []);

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
        if (!hasOpenDialog && effectiveConf?.active) {
          e.preventDefault();
          setInviteOpen(true);
        }
      } else if (e.key === 'Escape') {
        setInviteOpen(false);
        setConfirmEndConf(null);
        setLockModalOpen(false);
        setTouchPickState({ confId: '', payload: null });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [effectiveConf?.active]);

  useEffect(() => {
    if (!dropKind) return;
    const clearDrop = () => setDropKind(null);
    const onDocDragOver = (e: globalThis.DragEvent) => {
      if (e.clientX === 0 && e.clientY === 0) return;
      const r = centerRef.current?.getBoundingClientRect();
      if (r && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) {
        setDropKind(null);
      }
    };
    document.addEventListener('dragover', onDocDragOver);
    document.addEventListener('drop', clearDrop);
    document.addEventListener('dragend', clearDrop);
    window.addEventListener('blur', clearDrop);
    return () => {
      document.removeEventListener('dragover', onDocDragOver);
      document.removeEventListener('drop', clearDrop);
      document.removeEventListener('dragend', clearDrop);
      window.removeEventListener('blur', clearDrop);
    };
  }, [dropKind]);

  useEffect(() => {
    if (!confirmEnd) return;
    const t = setTimeout(() => setConfirmEndConf(null), 6000);
    return () => clearTimeout(t);
  }, [confirmEnd]);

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

  const { connectedCount, disconnectedCount, raisedHands, onlineGuestCount, allGuestsMuted } = useMemo(() => {
    let conn = 0;
    const hands: ParticipantInfo[] = [];
    let guests = 0;
    let guestsMuted = 0;
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      if (!p.online) continue;
      conn++;
      if (p.requestingFloor) hands.push(p);
      if (!p.isModerator && !p.isLecturer) {
        guests++;
        if (p.media?.mic === false) guestsMuted++;
      }
    }
    return {
      connectedCount: conn,
      disconnectedCount: parts.length - conn,
      raisedHands: hands,
      onlineGuestCount: guests,
      allGuestsMuted: guests > 0 && guestsMuted === guests,
    };
  }, [parts]);

  const totalSlots = useMemo(() => {
    const code = detail?.layout?.mosaic ?? '';
    return code && MOSAICS[code] && !MOSAICS[code].auto ? MOSAICS[code].cells.length : 0;
  }, [detail?.layout?.mosaic]);

  const pinnedCells = useMemo(() => detail?.layout?.cells ?? [], [detail?.layout?.cells]);

  const resolvedStage = useMemo(
    () => resolveStageSlots(parts, pinnedCells, detail?.layout?.onScreen ?? [], totalSlots),
    [parts, pinnedCells, detail?.layout?.onScreen, totalSlots]
  );

  const effectiveCells = useMemo(
    () => resolvedStage.resolvedSlots.map((s) => s.pid),
    [resolvedStage.resolvedSlots]
  );

  const handleQuickPlace = useCallback(
    (idx: number, pid: string, label?: string) => {
      void actions.place(idx, { kind: 'participant', id: pid }, label);
    },
    [actions]
  );

  const handleStagePlace = useCallback(
    (idx: number, src: Record<string, unknown>, lbl?: string) => {
      if (!activeConfId) return;
      const curParts = partsRef.current;
      const curCallingIds = activeCallingIdsRef.current;

      if (src.kind === 'account' && src.number) {
        const num = String(src.number);
        const onlineMatch = curParts.find((p) => p.online && String(p.id) === num);
        if (onlineMatch) {
          void actions.place(idx, { kind: 'participant', id: String(onlineMatch.id) }, lbl);
          return;
        }
        queuePendingPin(num, idx, lbl);
        if (!curCallingIds.has(num)) {
          markCalling([{ id: num, name: lbl }]);
          void actions.invite([num]);
        }
        say?.(t('room.callingAutoPin', { label: lbl || num, slot: idx + 1 }));
        return;
      }

      if (src.kind === 'address' && src.address) {
        const addr = String(src.address).trim();
        const proto = String(src.protocol || 'SIP');
        const onlineMatch = curParts.find(
          (p) => p.online && (String(p.id) === addr || String(p.id).endsWith(`/${addr}`))
        );
        if (onlineMatch) {
          void actions.place(idx, { kind: 'participant', id: String(onlineMatch.id) }, lbl);
          return;
        }
        queuePendingPin(addr, idx, lbl || addr);
        if (!curCallingIds.has(addr)) {
          markCalling([{ id: addr, name: lbl || addr, protocol: proto }]);
          void actions.dial(addr, proto);
        }
        say?.(t('room.callingAutoPin', { label: lbl || addr, slot: idx + 1 }));
        return;
      }

      if (src.kind === 'participant' && src.id) {
        const pid = String(src.id);
        const existing = curParts.find((p) => String(p.id) === pid);
        if (existing && !existing.online) {
          queuePendingPin(pid, idx, lbl || existing.name || pid);
          if (!curCallingIds.has(pid)) {
            markCalling([{ id: pid, name: lbl || existing.name || pid, protocol: existing.protocol || undefined }]);
            void actions.participant('call', [pid], true);
          }
          say?.(t('room.redialAutoPin', { label: lbl || existing.name || pid, slot: idx + 1 }));
          return;
        }
      }

      void actions.place(idx, src, lbl);
    },
    [actions, activeCallingIdsRef, activeConfId, markCalling, partsRef, queuePendingPin, say, t]
  );

  const handleStageClear = useCallback((idx: number) => void actions.clear(idx), [actions]);
  const handleStageSwap = useCallback((a: number, b: number) => void actions.swap(a, b), [actions]);
  const handleStageClearAll = useCallback(() => void runCmd('clearAll', () => actions.clearAll()), [actions, runCmd]);
  const handleStageMosaic = useCallback(
    (code: string) => void runCmd('mosaic', () => actions.mosaic(code)),
    [actions, runCmd]
  );

  const handlePartAction = useCallback(
    async (a: string, ids: string[], on?: boolean) => {
      if (a === 'call') {
        const curParts = partsRef.current;
        markCalling(
          ids.map((id) => {
            const found = curParts.find((p) => p.id === id);
            return { id, name: found?.name || id, protocol: found?.protocol || 'SIP' };
          })
        );
      }
      await actions.participant(a, ids, on);
    },
    [actions, markCalling, partsRef]
  );

  const handlePartMove = useCallback(
    (to: string, ids: string[]) => {
      setSelParts([]);
      void actions.move(to, ids);
    },
    [actions, setSelParts]
  );

  const handleGiveFloor = useCallback((id: string) => void actions.participant('giveFloor', [id], true), [actions]);
  const handleDismissFloor = useCallback(
    (ids: string[]) => {
      if (ids.length > 0) void actions.participant('dismissFloor', ids, false);
    },
    [actions]
  );
  const handleOpenAdvanced = useCallback((p: ParticipantInfo) => setAdvancedPartId(p.id), []);
  const handleShowTiter = useCallback(
    (p: ParticipantInfo) => {
      if (!mcuId || !activeConfId) return;
      void opsApi
        .showTiter(mcuId, activeConfId, p.id, { text: p.name || p.id, duration: 8 })
        .then(() => say(t('room.titerShownToast', { name: p.name || p.id })))
        .catch((err) => say(err instanceof Error ? err.message : t('room.titerErrorToast'), 'error'));
    },
    [mcuId, activeConfId, say, t]
  );

  const advancedPart = useMemo(
    () => (advancedPartId ? parts.find((p) => p.id === advancedPartId) ?? null : null),
    [advancedPartId, parts]
  );

  const handleCenterDrop = (e: DragEvent) => {
    e.preventDefault();
    setDropKind(null);
    const d = getDrag(e);
    clearDrag();
    if (!d || !effectiveConf?.active) return;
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

  const isLocked = !!(effectiveConf?.locked || effectiveConf?.openConference === false);
  const hasBg = Boolean(backgroundUrl && backgroundUrl.trim());

  const handleToggleMuteGuests = useCallback(
    () => void runCmd('muteGuests', () => actions.muteGuests?.(!allGuestsMuted)),
    [actions, allGuestsMuted, runCmd]
  );
  const handleStartRoom = useCallback(
    () => void runCmd('power', () => actions.startStop(true)),
    [actions, runCmd]
  );
  const handleRequestEndRoom = useCallback(() => setConfirmEnd(true), [setConfirmEnd]);
  const handleOpenInvite = useCallback(() => setInviteOpen(true), []);

  return (
    <div className="cockpit-workspace">
      <RoomCommandStrip
        effectiveConf={effectiveConf}
        detail={detail}
        isLocked={isLocked}
        allGuestsMuted={allGuestsMuted}
        onlineGuestCount={onlineGuestCount}
        pendingCmd={pendingCmd}
        workspaceMode={workspaceMode}
        onChangeWorkspaceMode={setWorkspaceMode}
        onOpenInvite={handleOpenInvite}
        onOpenLockModal={openLockModal}
        onToggleMuteGuests={handleToggleMuteGuests}
        onStartRoom={handleStartRoom}
        onRequestEndRoom={handleRequestEndRoom}
        onSelectMosaic={handleStageMosaic}
        onClearAllSlots={handleStageClearAll}
      />

      <div className={`cockpit-room-grid${rightOpen ? '' : ' cockpit-room-grid--solo'}`}>
        {dropKind && effectiveConf?.active && <div style={styles.dropOverlay} aria-hidden="true" />}
        {dropKind && effectiveConf?.active && (
          <div style={styles.dropBanner}>
            <PhoneOutgoing size={14} />
            <span>
              {dropKind === 'group'
                ? t('room.dropBannerGroup', { room: effectiveConf.name || effectiveConf.id })
                : workspaceMode === 'list'
                  ? t('room.dropBannerList', { room: effectiveConf.name || effectiveConf.id })
                  : t('room.dropBannerBalanced', { room: effectiveConf.name || effectiveConf.id })}
            </span>
          </div>
        )}
        <div
          ref={centerRef}
          className="cockpit-center"
          style={{ position: 'relative' }}
          onDragEnter={(e) => {
            if (!effectiveConf?.active) return;
            if (hasInviteDragPayload(e)) {
              allowDrop(e, 'copy');
              const next = hasGroupDragPayload(e) ? 'group' : 'endpoint';
              if (dropKind !== next) setDropKind(next);
            }
          }}
          onDragOver={(e) => {
            if (!effectiveConf?.active) return;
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
            if (!e.relatedTarget && (e.clientX !== 0 || e.clientY !== 0)) {
              const r = e.currentTarget.getBoundingClientRect();
              if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) {
                return;
              }
            }
            setDropKind(null);
          }}
          onDrop={handleCenterDrop}
        >

          {touchMode && touchPick && (
            <div style={styles.touchBanner}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Hand size={14} color="var(--status-warning-end)" />
                {touchPick.kind === 'cell'
                  ? t('room.touchHoldCell', { slot: touchPick.index + 1, label: touchPick.label || t('room.pinnedTag') })
                  : t('room.touchHoldPart', { label: touchPick.label || t('room.participantFallback') })}
              </span>
              <button type="button" className="ops-btn ops-btn--xs" onClick={() => setTouchPick(null)}>
                <X size={12} /> {t('room.touchCancelPick')}
              </button>
            </div>
          )}

          {!effectiveConf ? (
            <div style={styles.emptyStageWrap}>
              {hasBg && (
                <div
                  data-testid="empty-room-backdrop"
                  aria-hidden="true"
                  style={{
                    position: 'absolute',
                    inset: 0,
                    backgroundImage: `url("${backgroundUrl}")`,
                    backgroundSize: 'cover',
                    backgroundPosition: 'center',
                    opacity: 0.24,
                    pointerEvents: 'none',
                  }}
                />
              )}
              <div
                className="ops-panel"
                style={{
                  position: 'relative',
                  zIndex: 1,
                  padding: 28,
                  textAlign: 'center',
                  margin: 'auto',
                  maxWidth: 460,
                  backgroundColor: hasBg
                    ? 'color-mix(in srgb, var(--surface-panel) 88%, transparent)'
                    : undefined,
                  backdropFilter: hasBg ? 'blur(6px)' : undefined,
                }}
              >
                <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-primary)' }}>
                  {t('room.selectRoomHintTitle')}
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 6 }}>
                  {t('room.selectRoomHintDesc')}
                </div>
              </div>
            </div>
          ) : (
            <>
              <RaiseHandBar
                raisedHands={raisedHands}
                onGiveFloor={handleGiveFloor}
                onDismissFloor={handleDismissFloor}
              />

              {workspaceMode !== 'list' && (
                <div
                  style={
                    workspaceMode === 'stage'
                      ? { flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }
                      : workspaceMode === 'balanced' && stageHeight !== null
                        ? { height: stageHeight, flexShrink: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column' }
                        : { flexShrink: 0 }
                  }
                >
                  <SlotStageView
                    conf={effectiveConf}
                    detail={detail}
                    parts={parts}
                    resolvedStage={resolvedStage}
                    expanded={workspaceMode === 'stage'}
                    stageHeight={workspaceMode === 'balanced' ? stageHeight : null}
                    backgroundUrl={backgroundUrl}
                    touchMode={touchMode}
                    touchPick={touchPick}
                    onTouchPick={setTouchPick}
                    onPlace={handleStagePlace}
                    onClear={handleStageClear}
                    onSwap={handleStageSwap}
                    onClearAll={handleStageClearAll}
                    onAction={handlePartAction}
                    onOpenInvite={handleOpenInvite}
                    onOpenAdvanced={handleOpenAdvanced}
                    onShowTiter={handleShowTiter}
                    say={say}
                  />
                </div>
              )}

              {workspaceMode === 'balanced' && (
                <div
                  role="separator"
                  aria-orientation="horizontal"
                  aria-label={t('room.resizeStageAria')}
                  title={t('room.resizeStageTitle')}
                  className="rmx-h-resizer"
                  onDoubleClick={resetStageHeight}
                  onPointerDown={onStageResizeDown}
                >
                  <div className="rmx-h-resizer-pill" />
                </div>
              )}

              {workspaceMode !== 'stage' && (
                <section
                  className="ops-panel"
                  style={{
                    ...styles.workbench,
                    border: 'none',
                    boxShadow: 'none',
                  }}
                >
                  <div className="ops-workbench-tabs">
                    <button
                      type="button"
                      className={`ops-workbench-tab${workbenchTab === 'participants' ? ' ops-workbench-tab--active' : ''}`}
                      onClick={() => setWorkbenchTab('participants')}
                    >
                      <Users size={13} />
                      <span>{t('room.workbenchTabParticipants')}</span>
                      <span className="ops-badge ops-badge--sky">{connectedCount}</span>
                      {disconnectedCount > 0 && (
                        <span className="ops-badge ops-badge--red">
                          {t('room.disconnectedBadge', { count: disconnectedCount })}
                        </span>
                      )}
                    </button>

                    <button
                      type="button"
                      className={`ops-workbench-tab${workbenchTab === 'ops' ? ' ops-workbench-tab--active' : ''}`}
                      onClick={() => setWorkbenchTab('ops')}
                    >
                      <SlidersHorizontal size={13} />
                      <span>{t('room.workbenchTabConfig')}</span>
                    </button>
                  </div>

                  <div style={styles.workbenchBody}>
                    {workbenchTab === 'participants' ? (
                      <ParticipantGroupPanel
                        conf={effectiveConf}
                        confs={confs}
                        parts={parts}
                        callingTargets={activeCallingTargets}
                        onCancelCalling={cancelCalling}
                        cells={effectiveCells}
                        pinnedCells={pinnedCells}
                        totalSlots={totalSlots}
                        selParts={selParts}
                        setSelParts={setSelParts}
                        touchMode={touchMode}
                        touchPick={touchPick}
                        onTouchPick={setTouchPick}
                        onQuickPlace={handleQuickPlace}
                        onClearCell={handleStageClear}
                        onAction={handlePartAction}
                        onMove={handlePartMove}
                        onOpenAdvanced={handleOpenAdvanced}
                        onShowTiter={handleShowTiter}
                        searchInputRef={searchInputRef}
                      />
                    ) : (
                      <div style={{ padding: 8, flex: 1, minHeight: 0, overflow: 'auto' }}>
                        <BannerPanel
                          mcuId={mcuId}
                          conf={effectiveConf}
                          parts={parts}
                          selectedIds={selParts}
                          onSendMessage={actions.message}
                          onSaveMediaConfig={actions.updateMediaConfig}
                          say={say}
                        />
                      </div>
                    )}
                  </div>
                </section>
              )}
            </>
          )}
        </div>
      </div>

      <RoomModals
        mcuId={mcuId}
        activeConfId={activeConfId}
        effectiveConf={effectiveConf}
        directory={directory}
        parts={parts}
        pendingCmd={pendingCmd}
        inviteOpen={inviteOpen}
        onCloseInvite={() => setInviteOpen(false)}
        onInvite={async (nums) => {
          markCalling(nums.map((id) => ({ id })));
          return actions.invite(nums);
        }}
        onDial={async (addr, proto) => {
          markCalling([{ id: addr, name: addr, protocol: proto }]);
          return actions.dial(addr, proto);
        }}
        lockModalOpen={lockModalOpen}
        lockOpenConf={lockOpenConf}
        lockPin={lockPin}
        lockAllowAnon={lockAllowAnon}
        onChangeLockOpenConf={setLockOpenConf}
        onChangeLockPin={setLockPin}
        onChangeLockAllowAnon={setLockAllowAnon}
        onCloseLockModal={() => setLockModalOpen(false)}
        onApplyLock={async (opts) => {
          await runCmd('lock', async () => {
            await actions.lockConference?.(opts);
            setLockModalOpen(false);
          });
        }}
        advancedPart={advancedPart}
        onCloseAdvancedPart={() => setAdvancedPartId(null)}
        onPartAction={handlePartAction}
        confirmEnd={confirmEnd}
        onCancelEnd={() => setConfirmEnd(false)}
        onConfirmEnd={async () => {
          setConfirmEnd(false);
          await runCmd('power', () => actions.startStop(false));
        }}
        say={say}
      />
    </div>
  );
};

export const RoomWorkspace = memo(RoomWorkspaceComponent);

const styles: Record<string, CSSProperties> = {
  emptyStageWrap: {
    position: 'relative',
    flex: 1,
    minHeight: 0,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
    overflow: 'hidden',
  },
  workbench: { flex: '1 1 0%', minHeight: 260, display: 'flex', flexDirection: 'column', minWidth: 0, overflow: 'hidden' },
  workbenchBody: { padding: 0, flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' },
  dropOverlay: {
    position: 'absolute',
    inset: 3,
    border: '2px dashed var(--accent-primary)',
    backgroundColor: 'color-mix(in srgb, var(--accent-primary) 4%, transparent)',
    pointerEvents: 'none',
    zIndex: Z_INDEX.popover,
  },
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
