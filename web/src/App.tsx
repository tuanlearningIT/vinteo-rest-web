import {
  memo,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { PromptDialog } from '@/components/PromptDialog';
import {
  useConferenceDetail,
  useConferencesForMcu,
  useOpsAlerts,
  useOpsAuth,
  useOpsDirectory,
  useOpsInfra,
  useOpsRoomStore,
} from '@/context';
import { LoginScreen } from '@/features/auth/LoginScreen';
import { ClusterSidebar, ClusterStatusFooter } from '@/features/cluster';
import { useResizableSidebars, useRoomTabs, useThemeMode, useTouchMode } from '@/hooks';
import {
  AppHeader,
  ConferenceInfoModal,
  ConferenceLockModal,
  RightStudioRail,
  RoomWorkspace,
  useRoomCallingState,
  type RoomConfigRequest,
  type RoomWorkspaceActions,
} from '@/pages/ops-cockpit';
import { useSystemStatusQuery } from '@/queries';
import { opsApi } from '@/services';
import type {
  AdminModuleKey,
  ConferenceGroupNode,
  ConferenceSummary,
  DirectoryEntry,
  ParticipantInfo,
  SharedAddressbook,
  TemplateItem,
} from '@/types/vinteo';
import { readStorage, writeStorage } from '@/utils/formatters';
import { lazyWithRetry } from '@/utils/lazyWithRetry';
import {
  buildOnlineIdSet,
  canonicalCallTargetId,
  computeOnlineIdKey,
  isEphemeralBrowserParticipant,
  stripProtoPrefix,
} from '@/utils/participantList';
import { normalizePhoneProtocol, recordPhoneCall } from '@/utils/phoneHistory';

const AdminModalShell = lazyWithRetry(() => import('@/pages/admin-console/AdminModalShell'));
const CalendarPage = lazyWithRetry(() =>
  import('@/features/calendar/CalendarPage').then((m) => ({ default: m.CalendarPage }))
);
const PortalView = lazyWithRetry(() => import('@/pages/portal/PortalView'));
const ChangePasswordModal = lazyWithRetry(() =>
  import('@/features/auth/ChangePasswordModal').then((m) => ({ default: m.ChangePasswordModal }))
);

function isCalendarHash(): boolean {
  if (typeof window === 'undefined') return false;
  const params = new URLSearchParams(window.location.search);
  return window.location.hash === '#calendar' || params.get('view') === 'calendar';
}

const LEFT_COLLAPSED_KEY = 'vinteo_ops_left_collapsed_v1';
const EMPTY_PARTS: ParticipantInfo[] = [];

interface CockpitWorkspaceRegionProps {
  selectedMcu: string;
  confs: ConferenceSummary[];
  openTabs: string[];
  activeConfId: string;
  activeConf: ConferenceSummary | null;
  selectTab: (id: string) => void;
  closeTab: (id: string) => void;
  openCreateConf: () => void;
  directory: DirectoryEntry[];
  groups: ConferenceGroupNode[];
  refreshGroups: () => Promise<void>;
  sharedAb: SharedAddressbook;
  templates: TemplateItem[];
  touchMode: boolean;
  backgroundUrl?: string;
  rightOpen: boolean;
  toggleRight: () => void;
  startResizeRight: (e: ReactPointerEvent<HTMLDivElement>) => void;
  resetRightWidth: () => void;
  actions: RoomWorkspaceActions;
  configRequest: RoomConfigRequest | null;
  run: <T>(label: string, fn: () => Promise<T>) => Promise<T | null>;
  say: (msg: string, level?: 'info' | 'warn' | 'error') => void;
}

/**
 * Isolated subscriber to high-frequency SSE conference detail updates.
 * Keeping useConferenceDetail here ensures AppHeader, ClusterSidebar, and ClusterStatusFooter
 * NEVER re-render on participant/telemetry SSE ticks (crucial for >100 participants).
 */
const CockpitWorkspaceRegion = memo(function CockpitWorkspaceRegion({
  selectedMcu,
  confs,
  openTabs,
  activeConfId,
  activeConf,
  selectTab,
  closeTab,
  openCreateConf,
  directory,
  groups,
  refreshGroups,
  sharedAb,
  templates,
  touchMode,
  backgroundUrl,
  rightOpen,
  toggleRight,
  startResizeRight,
  resetRightWidth,
  actions,
  configRequest,
  run,
  say,
}: CockpitWorkspaceRegionProps) {
  const { t } = useTranslation();
  const roomStore = useOpsRoomStore();
  const detail = useConferenceDetail(selectedMcu, activeConfId);
  const parts = detail?.participants || EMPTY_PARTS;
  const detailConf = detail?.conference;
  const effectiveConf = useMemo(
    () => (detailConf ? ({ ...activeConf, ...detailConf } as ConferenceSummary) : activeConf),
    [activeConf, detailConf]
  );

  // Derive a stable Set of online IDs so RightStudioRail / DirectoryTreePanel only re-render on join/leave
  const onlineIdKey = useMemo(
    () => (effectiveConf?.active ? computeOnlineIdKey(parts) : ''),
    [effectiveConf?.active, parts]
  );
  const onlineIdSet = useMemo(() => buildOnlineIdSet(onlineIdKey), [onlineIdKey]);

  const handleOptimisticDisconnect = useCallback(
    (ids: string[]) => {
      if (!selectedMcu || !activeConfId || ids.length === 0) return;
      const idSet = new Set(ids.map(String));
      const canonSet = new Set(ids.map((id) => canonicalCallTargetId(String(id))));
      roomStore.patchDetail(
        selectedMcu,
        activeConfId,
        (cur) => {
          const list = cur.participants || [];
          let changed = false;
          const nextParts = list.map((p) => {
            if (!p.online) return p;
            const pid = String(p.id);
            const exact = idSet.has(pid);
            if (!exact && (isEphemeralBrowserParticipant(p) || !canonSet.has(canonicalCallTargetId(pid)))) return p;
            changed = true;
            return { ...p, online: false, speaking: false };
          });
          return changed ? { ...cur, participants: nextParts } : cur;
        },
        900
      );
    },
    [selectedMcu, activeConfId, roomStore]
  );

  const handleScheduleRefresh = useCallback(
    (delayMs = 700) => {
      if (!selectedMcu || !activeConfId) return;
      roomStore.scheduleRefreshDetail(selectedMcu, activeConfId, delayMs);
    },
    [selectedMcu, activeConfId, roomStore]
  );

  const callingState = useRoomCallingState({
    mcuId: selectedMcu,
    activeConfId,
    effectiveConf,
    detail,
    parts,
    directory,
    sharedAddressbook: sharedAb,
    place: actions.place,
    onOptimisticDisconnect: handleOptimisticDisconnect,
    onScheduleRefresh: handleScheduleRefresh,
  });

  const { activeCallingIds, activeCallingIdsRef, markCalling, clearCalling, cancelCalling } = callingState;

  const handleInviteNumber = useCallback(
    (num: string) => {
      const id = String(num).trim();
      if (!id) return;
      const callingNow = activeCallingIdsRef.current;
      if (callingNow.has(id) || callingNow.has(stripProtoPrefix(id)) || callingNow.has(canonicalCallTargetId(id))) return;
      markCalling([{ id }]);
      void Promise.resolve(actions.invite([id])).then((ok) => {
        if (ok === false) clearCalling([id]);
      });
    },
    [actions, activeCallingIdsRef, clearCalling, markCalling]
  );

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
          if (!m.mcu || m.mcu === selectedMcu) out.push({ id: m.number });
        }
        for (const ch of node.children || []) collectMembers(ch, out);
        return out;
      };
      const gNode = findGroup(groups);
      if (gNode) markCalling(collectMembers(gNode));
      void actions.inviteGroup(groupId, label);
    },
    [actions, groups, markCalling, selectedMcu]
  );

  const handleDialAddress = useCallback(
    (addr: string, proto: string) => {
      const target = String(addr).trim();
      if (!target) return;
      const callingNow = activeCallingIdsRef.current;
      const bare = stripProtoPrefix(target);
      const canon = canonicalCallTargetId(target);
      if (callingNow.has(target) || callingNow.has(bare) || callingNow.has(canon)) return;
      const abMatch = sharedAb.entries.find(
        (e) => e.address.trim() === target || canonicalCallTargetId(e.address) === canon
      );
      const displayName = abMatch?.name || target;
      markCalling([{ id: target, name: displayName, protocol: proto || 'SIP' }]);
      void Promise.resolve(actions.dial(target, proto || 'SIP', displayName)).then((ok) => {
        if (ok === false) clearCalling([target]);
      });
    },
    [actions, activeCallingIdsRef, clearCalling, markCalling, sharedAb.entries]
  );

  return (
    <>
      <main className="cockpit-main">
        <RoomWorkspace
          mcuId={selectedMcu}
          confs={confs}
          openTabs={openTabs}
          activeConfId={activeConfId}
          onSelectTab={selectTab}
          onCloseTab={closeTab}
          onCreateConf={openCreateConf}
          conf={activeConf}
          detail={detail}
          parts={parts}
          directory={directory}
          groups={groups}
          onGroupsChanged={refreshGroups}
          sharedAddressbook={sharedAb}
          templates={templates}
          touchMode={touchMode}
          backgroundUrl={backgroundUrl}
          rightOpen={rightOpen}
          onToggleRight={toggleRight}
          actions={actions}
          callingState={callingState}
          configRequest={configRequest}
          run={run}
          say={say}
        />
      </main>

      {rightOpen && (
        <>
          <div
            className="cockpit-resizer"
            role="separator"
            aria-orientation="vertical"
            aria-label={t('app.resizeRightAria')}
            onPointerDown={startResizeRight}
            onDoubleClick={resetRightWidth}
            style={{ touchAction: 'none' }}
            title={t('app.resizeWidthTitle')}
          />
          <RightStudioRail
            mcuId={selectedMcu}
            confId={activeConfId}
            conf={activeConf}
            confs={confs}
            onlineIdSet={onlineIdSet}
            callingIds={activeCallingIds}
            directory={directory}
            groups={groups}
            onGroupsChanged={refreshGroups}
            sharedAddressbook={sharedAb}
            templates={templates}
            touchMode={touchMode}
            backgroundUrl={backgroundUrl}
            onInviteNumber={handleInviteNumber}
            onInviteGroup={handleInviteGroup}
            onDialAddress={handleDialAddress}
            onCancelCalling={cancelCalling}
            onRunTemplate={actions.runTemplate}
            onCloseRightRail={toggleRight}
            run={run}
          />
        </>
      )}
    </>
  );
});

export default function App() {
  const { t } = useTranslation();
  const { theme, toggleTheme } = useThemeMode();
  const { touchMode, toggleTouch } = useTouchMode();
  const { startResizeLeft, startResizeRight, resetLeftWidth, resetRightWidth } = useResizableSidebars();
  const { openTabs, activeConfId, selectTab, closeTab, deselectTab, ensureDefaultTab, pruneTabs, resetTabs } = useRoomTabs();

  const { booting, user, hasPerm, branding, setBrandingLocal, clearMustChangePassword, login, logout } = useOpsAuth();
  const { mcus, selectedMcu, setSelectedMcu, activeMcu, portUsed, portTotal, licenseSummary, refreshAll, refreshMcuData } = useOpsInfra();
  const { online, alerts, unreadAlerts, say, run, markAlertsRead, clearAlerts } = useOpsAlerts();
  const { directory, groups, sharedAb, templates, refreshGroups } = useOpsDirectory();
  const roomStore = useOpsRoomStore();

  const confs = useConferencesForMcu(selectedMcu);
  const { data: systemStatus = null } = useSystemStatusQuery(selectedMcu, !!user && !!selectedMcu);

  const [leftCollapsed, setLeftCollapsed] = useState(() => readStorage(LEFT_COLLAPSED_KEY) === '1');
  const [rightOpen, setRightOpen] = useState(true);
  const [activeModule, setActiveModule] = useState<AdminModuleKey | null>(null);
  const [showChangePw, setShowChangePw] = useState(false);
  const [showCreateConfPrompt, setShowCreateConfPrompt] = useState(false);
  const [infoConfId, setInfoConfId] = useState<string | null>(null);
  const [confirmStopConfId, setConfirmStopConfId] = useState<string | null>(null);
  const [lockTargetConf, setLockTargetConf] = useState<{
    id: string;
    openConf: boolean;
    pin: string;
    allowAnon: boolean;
  } | null>(null);
  const [lockModalBusy, setLockModalBusy] = useState(false);
  const [roomConfigRequest, setRoomConfigRequest] = useState<RoomConfigRequest | null>(null);
  const configSeqRef = useRef(0);

  const autoOpenedMcuRef = useRef('');
  const directoryRef = useRef(directory);
  const sharedAbRef = useRef(sharedAb);
  const confsRef = useRef(confs);
  useEffect(() => {
    directoryRef.current = directory;
    sharedAbRef.current = sharedAb;
    confsRef.current = confs;
  }, [directory, sharedAb, confs]);

  useEffect(() => {
    writeStorage(LEFT_COLLAPSED_KEY, leftCollapsed ? '1' : '0');
  }, [leftCollapsed]);

  useEffect(() => {
    autoOpenedMcuRef.current = '';
    resetTabs();
  }, [selectedMcu, resetTabs]);

  useEffect(() => {
    if (confs.length > 0) {
      pruneTabs(new Set(confs.map((c) => String(c.id))));
    }
  }, [confs, pruneTabs]);

  useEffect(() => {
    if (selectedMcu && autoOpenedMcuRef.current !== selectedMcu && !activeConfId && confs.length > 0) {
      autoOpenedMcuRef.current = selectedMcu;
      ensureDefaultTab(String(confs[0].id));
    }
  }, [selectedMcu, activeConfId, confs, ensureDefaultTab]);

  useEffect(() => {
    roomStore.setWatch(selectedMcu, activeConfId);
    if (selectedMcu && activeConfId) {
      void roomStore.refreshDetail(selectedMcu, activeConfId);
    }
  }, [selectedMcu, activeConfId, roomStore]);

  const activeConf = useMemo(
    () => confs.find((c) => String(c.id) === String(activeConfId)) || null,
    [confs, activeConfId]
  );

  const toggleLeft = useCallback(() => setLeftCollapsed((v) => !v), []);
  const toggleRight = useCallback(() => setRightOpen((v) => !v), []);
  const openCreateConf = useCallback(() => setShowCreateConfPrompt(true), []);
  const openChangePw = useCallback(() => setShowChangePw(true), []);

  const [showCalendar, setShowCalendar] = useState<boolean>(() => isCalendarHash());

  useEffect(() => {
    const onHashChange = () => setShowCalendar(isCalendarHash());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const handleOpenCalendar = useCallback(() => {
    setActiveModule(null);
    setShowCalendar(true);
    if (window.location.hash !== '#calendar') {
      window.history.replaceState(null, '', '#calendar');
    }
  }, []);

  const handleCloseCalendar = useCallback(() => {
    setShowCalendar(false);
    if (window.location.hash === '#calendar') {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
  }, []);

  const handleOpenOpsConsoleFromCalendar = useCallback(
    (vmrAlias: string) => {
      handleCloseCalendar();
      const normalized = vmrAlias.trim();
      if (!normalized) return;
      const matched = confsRef.current.find(
        (c) => String(c.number || c.id) === normalized || String(c.id) === normalized
      );
      if (matched) selectTab(String(matched.id));
    },
    [handleCloseCalendar, selectTab]
  );

  const resetLayout = useCallback(() => {
    resetLeftWidth();
    resetRightWidth();
    setLeftCollapsed(false);
    setRightOpen(true);
  }, [resetLeftWidth, resetRightWidth]);

  const handleLogout = useCallback(async () => {
    setActiveModule(null);
    await logout();
  }, [logout]);

  const handleSelectSidebarConf = useCallback(
    (id: string) => {
      if (!id) deselectTab();
      else selectTab(id);
    },
    [deselectTab, selectTab]
  );

  const openRoomConfigPanel = useCallback(
    (cid: string, subTab: 'banner' | 'media') => {
      selectTab(cid);
      configSeqRef.current += 1;
      setRoomConfigRequest({ confId: cid, subTab, seq: configSeqRef.current });
    },
    [selectTab]
  );

  const sidebarConfAction = useMemo(
    () => ({
      onOpenInfo: (cid: string) => {
        setInfoConfId(cid);
      },
      startStop: (cid: string, on: boolean) => {
        if (!on) {
          setConfirmStopConfId(cid);
          return;
        }
        void run(t('room.actions.startRoom'), () => opsApi.start(selectedMcu, cid)).then(() => {
          void refreshMcuData(true);
          if (cid === activeConfId) void roomStore.refreshDetail(selectedMcu, cid);
        });
      },
      lock: (cid: string) => {
        const target = confsRef.current.find((c) => String(c.id) === String(cid));
        const currentlyLocked = !!(target?.locked || target?.openConference === false);
        setLockTargetConf({
          id: cid,
          openConf: !currentlyLocked,
          pin: target?.pin ?? '',
          allowAnon: target?.allowAnonymousCalls !== false,
        });
      },
      openBannerOverlay: (cid: string) => {
        openRoomConfigPanel(cid, 'banner');
      },
      openSettings: (cid: string) => {
        openRoomConfigPanel(cid, 'media');
      },
      deleteConf: (cid: string) => {
        void run(t('room.actions.deleteRoom'), () => opsApi.deleteConference(selectedMcu, cid)).then(() => {
          closeTab(cid);
          void refreshMcuData(true);
        });
      },
    }),
    [selectedMcu, activeConfId, run, refreshMcuData, roomStore, openRoomConfigPanel, closeTab, t]
  );

  const infoConf = useMemo(
    () => (infoConfId ? confs.find((c) => String(c.id) === String(infoConfId)) || null : null),
    [infoConfId, confs]
  );

  const confirmStopConf = useMemo(
    () => (confirmStopConfId ? confs.find((c) => String(c.id) === String(confirmStopConfId)) || null : null),
    [confirmStopConfId, confs]
  );

  const actions: RoomWorkspaceActions = useMemo(
    () => ({
      startStop: async (on) => {
        if (!selectedMcu || !activeConfId) return;
        await run(on ? t('room.actions.startRoom') : t('room.actions.stopRoom'), () =>
          on ? opsApi.start(selectedMcu, activeConfId) : opsApi.stop(selectedMcu, activeConfId)
        );
        await Promise.all([refreshMcuData(true), roomStore.refreshDetail(selectedMcu, activeConfId)]);
      },
      lockConference: async (lockedOrOpts) => {
        if (!selectedMcu || !activeConfId) return;
        const isLocking =
          typeof lockedOrOpts === 'boolean'
            ? lockedOrOpts
            : lockedOrOpts.locked ?? lockedOrOpts.openConference === false;
        await run(isLocking ? t('room.actions.updateSecurity') : t('room.actions.unlockRoom'), () =>
          opsApi.lockConference(selectedMcu, activeConfId, lockedOrOpts)
        );
        await Promise.all([refreshMcuData(true), roomStore.refreshDetail(selectedMcu, activeConfId)]);
      },
      muteGuests: async (on) => {
        if (!selectedMcu || !activeConfId) return;
        roomStore.patchDetail(
          selectedMcu,
          activeConfId,
          (cur) => {
            const list = cur.participants || [];
            let changed = false;
            const nextParts = list.map((p) => {
              if (!p.online || p.isModerator || p.isLecturer) return p;
              const nextMic = !on;
              const nextSpeaking = on ? false : p.speaking;
              if (p.media?.mic === nextMic && p.speaking === nextSpeaking) return p;
              changed = true;
              return {
                ...p,
                speaking: nextSpeaking,
                media: { ...p.media, mic: nextMic },
              };
            });
            return changed ? { ...cur, participants: nextParts } : cur;
          },
          3500
        );
        const ok = await run(on ? t('room.actions.muteGuests') : t('room.actions.unmuteGuests'), () =>
          opsApi.muteGuests(selectedMcu, activeConfId, on)
        );
        if (ok === null) await roomStore.refreshDetail(selectedMcu, activeConfId);
        else roomStore.scheduleRefreshDetail(selectedMcu, activeConfId, 3500);
      },
      setRecording: async (on) => {
        if (!selectedMcu || !activeConfId) return;
        roomStore.patchDetail(
          selectedMcu,
          activeConfId,
          (cur) => (cur.conference ? { ...cur, conference: { ...cur.conference, recording: on } } : cur),
          3500
        );
        const ok = await run(on ? t('room.actions.startRecording') : t('room.actions.stopRecording'), () =>
          opsApi.recording(selectedMcu, activeConfId, on)
        );
        if (ok === null) {
          await Promise.all([refreshMcuData(true), roomStore.refreshDetail(selectedMcu, activeConfId)]);
        } else {
          void refreshMcuData(true);
          roomStore.scheduleRefreshDetail(selectedMcu, activeConfId, 3500);
        }
      },
      updateMediaConfig: async (cfg) => {
        if (!selectedMcu || !activeConfId) return;
        await run(t('room.actions.updateMediaConfig'), () => opsApi.updateMediaConfig(selectedMcu, activeConfId, cfg));
        await Promise.all([refreshMcuData(true), roomStore.refreshDetail(selectedMcu, activeConfId)]);
      },
      mosaic: async (code) => {
        if (!selectedMcu || !activeConfId) return;
        await run(t('room.actions.changeLayout'), () => opsApi.mosaic(selectedMcu, activeConfId, code));
        await roomStore.refreshDetail(selectedMcu, activeConfId);
      },
      place: async (idx, source) => {
        if (!selectedMcu || !activeConfId) return;
        if (source.kind === 'participant' && typeof source.id === 'string') {
          const pid = source.id;
          roomStore.patchDetail(selectedMcu, activeConfId, (cur) => {
            if (!cur.layout) return cur;
            const cells = (cur.layout.cells || []).map((c) => (c === pid ? null : c));
            while (cells.length <= idx) cells.push(null);
            cells[idx] = pid;
            return { ...cur, layout: { ...cur.layout, cells } };
          });
        }
        const ok = await run(t('room.actions.pinSlot', { slot: idx + 1 }), () => opsApi.place(selectedMcu, activeConfId, idx, source));
        if (ok === null) await roomStore.refreshDetail(selectedMcu, activeConfId);
        else roomStore.scheduleRefreshDetail(selectedMcu, activeConfId);
      },
      clear: async (idx) => {
        if (!selectedMcu || !activeConfId) return;
        roomStore.patchDetail(selectedMcu, activeConfId, (cur) => {
          if (!cur.layout) return cur;
          const cells = [...(cur.layout.cells || [])];
          if (idx < cells.length) cells[idx] = null;
          return { ...cur, layout: { ...cur.layout, cells } };
        });
        const ok = await run(t('room.actions.clearSlot', { slot: idx + 1 }), () => opsApi.clear(selectedMcu, activeConfId, idx));
        if (ok === null) await roomStore.refreshDetail(selectedMcu, activeConfId);
        else roomStore.scheduleRefreshDetail(selectedMcu, activeConfId);
      },
      clearAll: async () => {
        if (!selectedMcu || !activeConfId) return;
        roomStore.patchDetail(selectedMcu, activeConfId, (cur) => {
          if (!cur.layout) return cur;
          return { ...cur, layout: { ...cur.layout, cells: (cur.layout.cells || []).map(() => null) } };
        });
        const ok = await run(t('room.actions.clearAllPins'), () => opsApi.clearAll(selectedMcu, activeConfId));
        if (ok === null) await roomStore.refreshDetail(selectedMcu, activeConfId);
        else roomStore.scheduleRefreshDetail(selectedMcu, activeConfId);
      },
      swap: async (a, b) => {
        if (!selectedMcu || !activeConfId) return;
        roomStore.patchDetail(selectedMcu, activeConfId, (cur) => {
          if (!cur.layout) return cur;
          const cells = [...(cur.layout.cells || [])];
          const max = Math.max(a, b);
          while (cells.length <= max) cells.push(null);
          [cells[a], cells[b]] = [cells[b] ?? null, cells[a] ?? null];
          return { ...cur, layout: { ...cur.layout, cells } };
        });
        const ok = await run(t('room.actions.swapSlots'), () => opsApi.swap(selectedMcu, activeConfId, a, b));
        if (ok === null) await roomStore.refreshDetail(selectedMcu, activeConfId);
        else roomStore.scheduleRefreshDetail(selectedMcu, activeConfId);
      },
      participant: async (action, ids, on) => {
        if (!selectedMcu || !activeConfId || !ids.length) return;
        const idSet = new Set(ids.map(String));
        const val = on !== false;
        const guardMs = action === 'disconnect' ? 900 : 1800;
        if (action !== 'call') {
          roomStore.patchDetail(
            selectedMcu,
            activeConfId,
            (cur) => {
              const list = cur.participants || [];
              if (action === 'remove') {
                return { ...cur, participants: list.filter((p) => !idSet.has(String(p.id))) };
              }
              return {
                ...cur,
                participants: list.map((p) => {
                  if (!idSet.has(String(p.id))) {
                    if ((action === 'lecturer' || action === 'giveFloor') && val && p.isLecturer) {
                      return { ...p, isLecturer: false };
                    }
                    return p;
                  }
                  if (action === 'mic') return { ...p, media: { ...p.media, mic: val } };
                  if (action === 'camera') return { ...p, media: { ...p.media, camera: val } };
                  if (action === 'audioOut') return { ...p, media: { ...p.media, audioOut: val } };
                  if (action === 'videoOut') return { ...p, media: { ...p.media, videoOut: val } };
                  if (action === 'lecturer') return { ...p, isLecturer: val };
                  if (action === 'role') return { ...p, isModerator: val, role: val ? 'chair' : 'participant' };
                  if (action === 'giveFloor') return { ...p, isLecturer: true, requestingFloor: false, media: { ...p.media, mic: true } };
                  if (action === 'dismissFloor') return { ...p, requestingFloor: false };
                  if (action === 'disconnect') return { ...p, online: false, speaking: false };
                  if (action === 'hide') return { ...p, hidden: true };
                  if (action === 'show') return { ...p, hidden: false };
                  return p;
                }),
              };
            },
            guardMs
          );
        }
        const CHUNK = 200;
        const ok = await run(`${t('room.actions.participantOp', { action })}${ids.length > 1 ? ` (${ids.length})` : ''}`, async () => {
          if (ids.length <= CHUNK) {
            await opsApi.action(selectedMcu, activeConfId, action, ids, on);
            return true;
          }
          for (let i = 0; i < ids.length; i += CHUNK) {
            await opsApi.action(selectedMcu, activeConfId, action, ids.slice(i, i + CHUNK), on);
          }
          return true;
        });
        if (ok === null) await roomStore.refreshDetail(selectedMcu, activeConfId);
        else roomStore.scheduleRefreshDetail(selectedMcu, activeConfId, action === 'disconnect' ? 700 : 2000);
        return ok !== null;
      },
      move: async (toConf, ids) => {
        if (!selectedMcu || !activeConfId) return;
        await run(t('room.actions.moveParticipant'), () => opsApi.move(selectedMcu, toConf, activeConfId, ids));
        await roomStore.refreshDetail(selectedMcu, activeConfId);
      },
      invite: async (numbers) => {
        if (!selectedMcu || !activeConfId) return false;
        const ok = await run(t('room.actions.inviteParticipants'), () => opsApi.invite(selectedMcu, activeConfId, numbers));
        const failed = ok === null;
        for (const raw of numbers) {
          const num = String(raw).trim();
          if (!num) continue;
          const dirHit = directoryRef.current.find((d) => String(d.number) === num);
          const abHit = sharedAbRef.current.entries.find(
            (e) => e.address.trim() === num || canonicalCallTargetId(e.address) === canonicalCallTargetId(num)
          );
          recordPhoneCall(selectedMcu, {
            target: num,
            name: dirHit?.name || abHit?.name || num,
            protocol: normalizePhoneProtocol(dirHit?.protocol || abHit?.protocol),
            direction: failed ? 'missed' : 'outgoing',
            failed,
          });
        }
        if (ok !== null) {
          const called = (ok as { called?: unknown[] }).called;
          if (Array.isArray(called) && called.length === 0) {
            roomStore.scheduleRefreshDetail(selectedMcu, activeConfId, 700);
          } else {
            await roomStore.refreshDetail(selectedMcu, activeConfId);
          }
        }
        return ok !== null;
      },
      inviteGroup: async (groupId, label) => {
        if (!selectedMcu || !activeConfId) return;
        const ok = await run(t('room.actions.inviteGroup', { name: label || '' }).trim(), () => opsApi.inviteGroup(groupId, selectedMcu, activeConfId));
        if (ok !== null) await roomStore.refreshDetail(selectedMcu, activeConfId);
      },
      dial: async (addr, proto, name) => {
        if (!selectedMcu || !activeConfId) return false;
        const ok = await run(t('room.actions.dialAddress', { addr }), () => opsApi.dial(selectedMcu, activeConfId, addr, proto, name));
        const cancelled = Boolean(ok && (ok as { cancelled?: boolean }).cancelled);
        if (!cancelled) {
          const target = String(addr).trim();
          if (target) {
            const canon = canonicalCallTargetId(target);
            const dirHit = directoryRef.current.find((d) => String(d.number) === target);
            const abHit = sharedAbRef.current.entries.find(
              (e) => e.address.trim() === target || canonicalCallTargetId(e.address) === canon
            );
            const failed = ok === null;
            recordPhoneCall(selectedMcu, {
              target,
              name: (name && name.trim()) || abHit?.name || dirHit?.name || target,
              protocol: normalizePhoneProtocol(proto || abHit?.protocol || dirHit?.protocol),
              direction: failed ? 'missed' : 'outgoing',
              failed,
            });
          }
        }
        if (ok !== null) {
          if (cancelled) {
            roomStore.scheduleRefreshDetail(selectedMcu, activeConfId, 700);
          } else {
            await roomStore.refreshDetail(selectedMcu, activeConfId);
          }
        } else {
          roomStore.scheduleRefreshDetail(selectedMcu, activeConfId, 200);
        }
        return ok !== null;
      },
      message: async (text, ids, style) => {
        if (!selectedMcu || !activeConfId) return false;
        const ok = await run(style?.clear ? t('room.actions.clearBanner') : t('room.actions.sendBanner'), () => opsApi.message(selectedMcu, activeConfId, text, ids, style));
        if (ok !== null) say(style?.clear ? t('room.bannerClearedToast') : t('room.bannerSentToast'));
        return ok !== null;
      },
      runTemplate: async (tpl) => {
        const m = tpl.mcu || selectedMcu;
        const c = tpl.conf || activeConfId;
        if (!m || !c) {
          say(t('room.templateNoRoomWarn'), 'warn');
          return;
        }
        const ok = await run(t('room.actions.runTemplate', { name: tpl.name }), async () => {
          await opsApi.start(m, c);
          if (tpl.mosaic) await opsApi.mosaic(m, c, tpl.mosaic);
          if (tpl.banner) await opsApi.message(m, c, tpl.banner);
          return true;
        });
        if (ok) say(t('room.templateStarted', { name: tpl.name }));
        await Promise.all([refreshMcuData(true), roomStore.refreshDetail(m, c)]);
      },
    }),
    [selectedMcu, activeConfId, run, say, refreshMcuData, roomStore, t]
  );

  if (booting) {
    return (
      <div style={{ height: 'calc(100vh / var(--ui-zoom, 1))', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, color: 'var(--text-muted)', fontSize: 13 }}>
        <Loader2 size={16} color="var(--icon-sky)" className="ops-spin" />
        {t('app.booting')}
      </div>
    );
  }

  if (!user) {
    return <LoginScreen branding={branding} theme={theme} onToggleTheme={toggleTheme} onLogin={login} />;
  }

  if (!hasPerm('console')) {
    return (
      <Suspense fallback={null}>
        <PortalView
          theme={theme}
          onToggleTheme={toggleTheme}
          onOpenChangePassword={openChangePw}
        />
        {showChangePw && (
          <ChangePasswordModal
            onClose={() => setShowChangePw(false)}
            onSuccess={(m) => {
              clearMustChangePassword();
              say(m);
            }}
          />
        )}
      </Suspense>
    );
  }

  if (showCalendar) {
    return (
      <Suspense fallback={null}>
        <CalendarPage
          theme={theme}
          onToggleTheme={toggleTheme}
          onExitCalendar={handleCloseCalendar}
          onOpenOpsConsole={handleOpenOpsConsoleFromCalendar}
        />
      </Suspense>
    );
  }

  return (
    <div className="ops-cockpit-shell">
      <AppHeader
        branding={branding}
        user={user}
        theme={theme}
        onToggleTheme={toggleTheme}
        touchMode={touchMode}
        onToggleTouch={toggleTouch}
        leftCollapsed={leftCollapsed}
        onToggleLeft={toggleLeft}
        onResetLayout={resetLayout}
        onOpenModule={setActiveModule}
        onOpenCalendar={handleOpenCalendar}
        onOpenChangePassword={openChangePw}
        activeMcuHost={activeMcu?.host}
        activeMcuBaseUrl={activeMcu?.baseUrl}
        alerts={alerts}
        unreadAlerts={unreadAlerts}
        onMarkAlertsRead={markAlertsRead}
        onClearAlerts={clearAlerts}
        onLogout={handleLogout}
      />

      <div className="cockpit-body">
        <ClusterSidebar
          collapsed={leftCollapsed}
          onToggleCollapse={toggleLeft}
          mcus={mcus}
          selectedMcu={selectedMcu}
          onSelectMcu={setSelectedMcu}
          conferences={confs}
          selectedConf={activeConfId}
          onSelectConf={handleSelectSidebarConf}
          onCreateConf={openCreateConf}
          systemStatus={systemStatus}
          licenseSummary={licenseSummary}
          onConfAction={sidebarConfAction}
        />

        {!leftCollapsed && (
          <div
            className="cockpit-resizer"
            role="separator"
            aria-orientation="vertical"
            aria-label={t('app.resizeLeftAria')}
            onPointerDown={startResizeLeft}
            style={{ touchAction: 'none' }}
            onDoubleClick={resetLeftWidth}
            title={t('app.resizeWidthTitle')}
          />
        )}

        <CockpitWorkspaceRegion
          selectedMcu={selectedMcu}
          confs={confs}
          openTabs={openTabs}
          activeConfId={activeConfId}
          activeConf={activeConf}
          selectTab={selectTab}
          closeTab={closeTab}
          openCreateConf={openCreateConf}
          directory={directory}
          groups={groups}
          refreshGroups={refreshGroups}
          sharedAb={sharedAb}
          templates={templates}
          touchMode={touchMode}
          backgroundUrl={branding.backgroundUrl}
          rightOpen={rightOpen}
          toggleRight={toggleRight}
          startResizeRight={startResizeRight}
          resetRightWidth={resetRightWidth}
          actions={actions}
          configRequest={roomConfigRequest}
          run={run}
          say={say}
        />
      </div>

      <ClusterStatusFooter
        online={online}
        portUsed={portUsed}
        portTotal={portTotal}
        licenseSummary={licenseSummary}
        mcuOk={activeMcu ? !!activeMcu.status?.ok : true}
        cpuPct={systemStatus?.cpuPct ?? null}
      />

      {activeModule && (
        <Suspense fallback={null}>
          <AdminModalShell
            moduleKey={activeModule}
            onSelectModule={setActiveModule}
            onClose={() => setActiveModule(null)}
            mcuId={selectedMcu}
            confs={confs}
            user={user}
            branding={branding}
            onBrandingChange={setBrandingLocal}
            onOpenCalendar={handleOpenCalendar}
            onRefreshData={() => {
              void refreshAll();
              void refreshMcuData(true);
            }}
            say={say}
          />
        </Suspense>
      )}

      {showChangePw && (
        <Suspense fallback={null}>
          <ChangePasswordModal
            onClose={() => setShowChangePw(false)}
            onSuccess={(m) => {
              clearMustChangePassword();
              say(m);
            }}
          />
        </Suspense>
      )}

      {showCreateConfPrompt && selectedMcu && (
        <PromptDialog
          title={t('cluster.createConfTitle')}
          label={t('cluster.createConfLabel')}
          placeholder={t('cluster.createConfPlaceholder')}
          onCancel={() => setShowCreateConfPrompt(false)}
          onSubmit={async (name) => {
            const created = await run(t('cluster.createConfAction'), () => opsApi.createConference(selectedMcu, name));
            if (created?.id) {
              setShowCreateConfPrompt(false);
              say(t('cluster.createConfSuccess', { name }));
              await refreshMcuData(true);
              selectTab(String(created.id));
            }
          }}
        />
      )}

      {infoConf && (
        <ConferenceInfoModal
          conf={infoConf}
          isOpenInWorkspace={String(activeConfId) === String(infoConf.id)}
          onOpenRoom={() => selectTab(String(infoConf.id))}
          onClose={() => setInfoConfId(null)}
        />
      )}

      {lockTargetConf && selectedMcu && (
        <ConferenceLockModal
          mcuId={selectedMcu}
          openConf={lockTargetConf.openConf}
          pin={lockTargetConf.pin}
          allowAnon={lockTargetConf.allowAnon}
          busy={lockModalBusy}
          onChangeOpenConf={(openConf) =>
            setLockTargetConf((cur) => (cur ? { ...cur, openConf } : cur))
          }
          onChangePin={(pin) =>
            setLockTargetConf((cur) => (cur ? { ...cur, pin } : cur))
          }
          onChangeAllowAnon={(allowAnon) =>
            setLockTargetConf((cur) => (cur ? { ...cur, allowAnon } : cur))
          }
          onClose={() => setLockTargetConf(null)}
          onApply={async (opts) => {
            const targetId = lockTargetConf.id;
            const isLocking = opts.locked ?? opts.openConference === false;
            setLockModalBusy(true);
            try {
              await run(isLocking ? t('room.actions.updateSecurity') : t('room.actions.unlockRoom'), () =>
                opsApi.lockConference(selectedMcu, targetId, opts)
              );
              await Promise.all([
                refreshMcuData(true),
                targetId === activeConfId ? roomStore.refreshDetail(selectedMcu, targetId) : Promise.resolve(),
              ]);
              setLockTargetConf(null);
            } finally {
              setLockModalBusy(false);
            }
          }}
          say={say}
        />
      )}

      {confirmStopConf && selectedMcu && (
        <ConfirmDialog
          title={t('room.stopRoomConfirmTitle')}
          message={t('room.stopRoomConfirmMsg', { name: confirmStopConf.name || confirmStopConf.id })}
          confirmLabel={t('room.stopRoomConfirmBtn')}
          danger
          onCancel={() => setConfirmStopConfId(null)}
          onConfirm={async () => {
            const targetId = String(confirmStopConf.id);
            setConfirmStopConfId(null);
            await run(t('room.actions.stopRoom'), () => opsApi.stop(selectedMcu, targetId));
            await Promise.all([
              refreshMcuData(true),
              targetId === activeConfId ? roomStore.refreshDetail(selectedMcu, targetId) : Promise.resolve(),
            ]);
          }}
        />
      )}
    </div>
  );
}
