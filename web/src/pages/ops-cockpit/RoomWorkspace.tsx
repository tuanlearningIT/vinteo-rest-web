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
  type MouseEvent as ReactMouseEvent,
  type SetStateAction,
} from 'react';
import {
  Disc,
  Hand,
  LayoutTemplate,
  PanelRight,
  PhoneOff,
  PhoneOutgoing,
  Play,
  Plus,
  SlidersHorizontal,
  Star,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { StatusDot } from '@/components/StatusDot';
import { BannerPanel } from '@/features/operations';
import { ParticipantGroupPanel } from '@/features/participants';
import { SlotStageView } from '@/features/stage';
import { SmartLayoutPicker } from '@/features/workspace';
import type {
  ConferenceDetail,
  ConferenceGroupNode,
  ConferenceSummary,
  DirectoryEntry,
  DragPayload,
  ParticipantInfo,
  SharedAddressbook,
  TemplateItem,
} from '@/types/vinteo';
import { allowDrop, getDrag, hasDragPayload } from '@/utils/dnd';
import { RightStudioRail } from './RightStudioRail';

const InviteDialog = lazy(() => import('@/features/operations').then((m) => ({ default: m.InviteDialog })));

export interface RoomWorkspaceActions {
  startStop: (on: boolean) => Promise<void>;
  recording: (on: boolean) => Promise<void>;
  lecturerMode: (on: boolean) => Promise<void>;
  mosaic: (code: string) => Promise<void>;
  place: (idx: number, source: Record<string, unknown>, label?: string) => Promise<void>;
  clear: (idx: number) => Promise<void>;
  clearAll: () => Promise<void>;
  swap: (a: number, b: number) => Promise<void>;
  participant: (action: string, ids: string[], on?: boolean) => Promise<void>;
  move: (toConf: string, ids: string[]) => Promise<void>;
  invite: (numbers: string[]) => Promise<void>;
  inviteGroup: (groupId: string, label?: string) => Promise<void>;
  dial: (addr: string, proto: string) => Promise<void>;
  message: (text: string, ids?: string[]) => Promise<void>;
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
  onResizeRightStart: (e: ReactMouseEvent) => void;
  onResetRightWidth: () => void;
  actions: RoomWorkspaceActions;
  run: <T>(label: string, fn: () => Promise<T>) => Promise<T | null>;
  say: (msg: string, level?: 'info' | 'warn' | 'error') => void;
}

export const RoomWorkspace: FC<RoomWorkspaceProps> = ({
  mcuId,
  confs,
  openTabs,
  activeConfId,
  onSelectTab,
  onCloseTab,
  onCreateConf,
  conf,
  detail,
  parts,
  selParts,
  setSelParts,
  directory,
  groups,
  onGroupsChanged,
  sharedAddressbook,
  templates,
  touchMode = false,
  rightOpen,
  onToggleRight,
  onResizeRightStart,
  onResetRightWidth,
  actions,
  run,
  say,
}) => {
  const [stageVisible, setStageVisible] = useState(true);
  const [workbenchTab, setWorkbenchTab] = useState<'participants' | 'ops'>('participants');
  const [confirmEndConf, setConfirmEndConf] = useState<string | null>(null);
  const confirmEnd = confirmEndConf === activeConfId;
  const setConfirmEnd = (on: boolean) => setConfirmEndConf(on ? activeConfId : null);
  const [dropActive, setDropActive] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [touchPickState, setTouchPickState] = useState<{ confId: string; payload: DragPayload | null }>({ confId: '', payload: null });
  const touchPick = touchMode && touchPickState.confId === activeConfId ? touchPickState.payload : null;
  const setTouchPick = useCallback(
    (payload: DragPayload | null) => setTouchPickState({ confId: activeConfId, payload }),
    [activeConfId]
  );
  const [lecturerOverride, setLecturerOverride] = useState<{ confId: string; on: boolean } | null>(null);
  const [callingMap, setCallingMap] = useState<
    Record<string, { confId: string; id: string; name: string; protocol: string }>
  >({});

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const callingTimersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  useEffect(() => {
    const timers = callingTimersRef.current;
    return () => {
      for (const t of Object.values(timers)) clearTimeout(t);
    };
  }, []);

  const markCalling = useCallback(
    (targets: Array<{ id: string; name?: string; protocol?: string }>) => {
      if (!activeConfId || targets.length === 0) return;
      const entries: Array<{ key: string; entry: { confId: string; id: string; name: string; protocol: string } }> = [];
      for (const t of targets) {
        const id = String(t.id).trim();
        if (!id) continue;
        const key = `${activeConfId}:${id}`;
        entries.push({
          key,
          entry: {
            confId: activeConfId,
            id,
            name: t.name || directory.find((d) => d.number === id)?.name || id,
            protocol: t.protocol || directory.find((d) => d.number === id)?.protocol || 'SIP',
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
    [activeConfId, directory]
  );

  const activeCallingTargets = useMemo(() => {
    const onlineIds = new Set(parts.filter((p) => p.online).map((p) => String(p.id)));
    return Object.values(callingMap).filter(
      (entry) => entry.confId === activeConfId && !onlineIds.has(entry.id)
    );
  }, [callingMap, activeConfId, parts]);

  const activeCallingIds = useMemo(
    () => new Set(activeCallingTargets.map((t) => t.id)),
    [activeCallingTargets]
  );

  // Đồng bộ trạng thái Giảng viên & Ghi hình theo GET /api/v1/conference/{id} (vì list API không trả về các trường này)
  const serverLecturer = detail?.conference?.lecturerMode ?? conf?.lecturerMode ?? false;
  const lecturerOn = lecturerOverride && lecturerOverride.confId === activeConfId ? lecturerOverride.on : serverLecturer;
  const isRecording = detail?.conference?.recording ?? conf?.recording ?? false;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const hasOpenDialog = Boolean(document.querySelector('[role="dialog"]'));
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        if (hasOpenDialog) return;
        e.preventDefault();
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

  const handleInviteNumber = useCallback(
    (num: string) => {
      markCalling([{ id: num }]);
      void actions.invite([num]);
    },
    [markCalling, actions]
  );

  const handleDialAddress = useCallback(
    (addr: string, proto: string) => {
      markCalling([{ id: addr, name: addr, protocol: proto }]);
      void actions.dial(addr, proto);
    },
    [markCalling, actions]
  );

  const handleRunTemplate = useCallback((tpl: TemplateItem) => actions.runTemplate(tpl), [actions]);

  useEffect(() => {
    if (!confirmEnd) return;
    const t = setTimeout(() => setConfirmEndConf(null), 6000);
    return () => clearTimeout(t);
  }, [confirmEnd]);

  const connectedCount = parts.filter((p) => p.online).length;
  const disconnectedCount = parts.length - connectedCount;

  const handleCenterDrop = (e: DragEvent) => {
    e.preventDefault();
    setDropActive(false);
    const d = getDrag(e);
    if (!d || !conf?.active) return;
    if (d.kind === 'account') {
      markCalling([{ id: d.number, name: d.label }]);
      void actions.invite([d.number]);
    } else if (d.kind === 'address') {
      markCalling([{ id: d.address, name: d.label || d.address, protocol: d.protocol || 'SIP' }]);
      void actions.dial(d.address, d.protocol || 'SIP');
    } else if (d.kind === 'group') {
      void actions.inviteGroup(d.id, d.label);
    }
  };

  return (
    <div className="cockpit-workspace">
      <div style={styles.cmdStrip}>
        <div style={styles.tabsZone} role="tablist" aria-label="Phòng hội nghị đang mở">
          {openTabs.map((tid) => {
            const c = confs.find((x) => String(x.id) === String(tid));
            const isAct = String(tid) === String(activeConfId);
            return (
              <div
                key={tid}
                role="tab"
                aria-selected={isAct}
                className={`ops-tab-item${isAct ? ' ops-tab-item--active' : ''}`}
                style={styles.tabItem}
                onClick={() => onSelectTab(tid)}
              >
                <StatusDot state={c?.active ? 'online' : 'disconnected'} size={6} pulse={!!c?.active} />
                <span style={styles.tabLabel} title={c?.name || tid}>{c?.name || tid}</span>
                <button
                  type="button"
                  style={styles.tabClose}
                  onClick={(e) => {
                    e.stopPropagation();
                    onCloseTab(tid);
                  }}
                  title="Đóng tab"
                >
                  <X size={11} />
                </button>
              </div>
            );
          })}
          <button type="button" className="ops-icon-btn" style={{ width: 24, height: 24 }} onClick={onCreateConf} title="Tạo phòng hội nghị mới">
            <Plus size={12} />
          </button>
        </div>

        <div style={styles.actionsZone}>
          {conf?.active && (
            <button type="button" className="ops-btn ops-btn--sm ops-btn--primary" onClick={() => setInviteOpen(true)} title="Mời điểm cầu (Ctrl+I)">
              <UserPlus size={13} /> Mời
            </button>
          )}

          {!conf?.active ? (
            <button type="button" className="ops-btn ops-btn--sm ops-btn--success" disabled={!conf} onClick={() => void actions.startStop(true)}>
              <Play size={12} /> Bật phòng
            </button>
          ) : (
            <>
              <button
                type="button"
                className={`ops-btn ops-btn--sm${lecturerOn ? ' ops-btn--amber' : ''}`}
                onClick={async () => {
                  const next = !lecturerOn;
                  setLecturerOverride({ confId: activeConfId, on: next });
                  try {
                    await actions.lecturerMode(next);
                  } finally {
                    setLecturerOverride(null);
                  }
                }}
              >
                <Star size={12} /> {lecturerOn ? 'Đang Giảng viên' : 'Giảng viên'}
              </button>

              <button
                type="button"
                className={`ops-btn ops-btn--sm${isRecording ? ' ops-btn--danger' : ''}`}
                onClick={() => void actions.recording(!isRecording)}
              >
                <Disc size={12} color={isRecording ? '#ffffff' : 'var(--status-danger)'} />
                {isRecording ? 'Dừng REC' : 'REC'}
              </button>

              {!confirmEnd ? (
                <button type="button" className="ops-btn ops-btn--sm ops-btn--red-soft" onClick={() => setConfirmEnd(true)}>
                  <PhoneOff size={12} /> Kết thúc
                </button>
              ) : (
                <div style={{ display: 'inline-flex', gap: 3 }}>
                  <button
                    type="button"
                    className="ops-btn ops-btn--sm ops-btn--danger"
                    onClick={() => {
                      setConfirmEnd(false);
                      void actions.startStop(false);
                    }}
                  >
                    Xác nhận ngắt
                  </button>
                  <button type="button" className="ops-btn ops-btn--sm" onClick={() => setConfirmEnd(false)}>Hủy</button>
                </div>
              )}
            </>
          )}

          <span className="ops-divider-v" />

          {!stageVisible && (
            <SmartLayoutPicker currentCode={detail?.layout?.mosaic ?? null} disabled={!conf} onSelect={(code) => void actions.mosaic(code)} />
          )}

          <button
            type="button"
            className={`ops-icon-btn${stageVisible ? ' ops-icon-btn--active' : ''}`}
            onClick={() => setStageVisible((v) => !v)}
            title={stageVisible ? 'Ẩn sơ đồ bố cục' : 'Hiện sơ đồ bố cục'}
          >
            <LayoutTemplate size={13} />
          </button>

          <button
            type="button"
            className={`ops-icon-btn${rightOpen ? ' ops-icon-btn--active' : ''}`}
            onClick={onToggleRight}
            title={rightOpen ? 'Ẩn thanh Giám sát & Danh bạ' : 'Hiện thanh Giám sát & Danh bạ'}
          >
            <PanelRight size={13} />
          </button>
        </div>
      </div>

      <div className={`cockpit-room-grid${rightOpen ? '' : ' cockpit-room-grid--solo'}`}>
        <div
          className="cockpit-center"
          style={dropActive ? { outline: '2px dashed var(--accent-primary)', outlineOffset: -2 } : undefined}
          onDragOver={(e) => {
            if (!conf?.active) return;
            if (hasDragPayload(e)) {
              allowDrop(e);
              if (!dropActive) setDropActive(true);
            }
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
              setDropActive(false);
            }
          }}
          onDrop={handleCenterDrop}
        >
          {dropActive && conf?.active && (
            <div style={styles.dropBanner}>
              <PhoneOutgoing size={14} /> Thả điểm cầu hoặc nhóm vào đây để gọi mời vào phòng {conf.name || conf.id}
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
              {stageVisible && (
                <SlotStageView
                  conf={conf}
                  detail={detail}
                  parts={parts}
                  touchMode={touchMode}
                  touchPick={touchPick}
                  onTouchPick={setTouchPick}
                  onPlace={(idx, src, lbl) => void actions.place(idx, src, lbl)}
                  onClear={(idx) => void actions.clear(idx)}
                  onSwap={(a, b) => void actions.swap(a, b)}
                  onClearAll={() => void actions.clearAll()}
                  onMosaic={(code) => void actions.mosaic(code)}
                  say={say}
                />
              )}

              <section className="ops-panel" style={styles.workbench}>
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
                    <span>Banner · Cài đặt phòng</span>
                  </button>
                </div>

                <div style={styles.workbenchBody}>
                  {workbenchTab === 'participants' ? (
                    <ParticipantGroupPanel
                      conf={conf}
                      confs={confs}
                      parts={parts}
                      callingTargets={activeCallingTargets}
                      cells={detail?.layout?.cells || []}
                      selParts={selParts}
                      setSelParts={setSelParts}
                      touchMode={touchMode}
                      touchPick={touchPick}
                      onTouchPick={setTouchPick}
                      onAction={(a, ids, on) => {
                        if (a === 'call') {
                          markCalling(
                            ids.map((id) => {
                              const found = parts.find((p) => p.id === id);
                              return { id, name: found?.name || id, protocol: found?.protocol || 'SIP' };
                            })
                          );
                        }
                        void actions.participant(a, ids, on);
                      }}
                      onMove={(to, ids) => void actions.move(to, ids)}
                      searchInputRef={searchInputRef}
                    />
                  ) : (
                    <BannerPanel conf={conf} selectedIds={selParts} onSendMessage={actions.message} />
                  )}
                </div>
              </section>
            </>
          )}
        </div>

        {rightOpen && (
          <>
            <div
              className="cockpit-resizer"
              onMouseDown={onResizeRightStart}
              onDoubleClick={onResetRightWidth}
              title="Kéo để thay đổi độ rộng · Nhấp đúp để khôi phục mặc định"
            />
            <RightStudioRail
              mcuId={mcuId}
              confId={activeConfId}
              conf={conf}
              confs={confs}
              parts={parts}
              callingIds={activeCallingIds}
              directory={directory}
              groups={groups}
              onGroupsChanged={onGroupsChanged}
              sharedAddressbook={sharedAddressbook}
              templates={templates}
              touchMode={touchMode}
              touchPick={touchPick}
              onTouchPick={setTouchPick}
              onInviteNumber={handleInviteNumber}
              onDialAddress={handleDialAddress}
              onRunTemplate={handleRunTemplate}
              onCloseRightRail={onToggleRight}
              run={run}
            />
          </>
        )}
      </div>

      {inviteOpen && (
        <Suspense fallback={null}>
          <InviteDialog
            roomLabel={conf?.name || activeConfId}
            directory={directory}
            onInvite={async (nums) => {
              markCalling(nums.map((id) => ({ id })));
              await actions.invite(nums);
            }}
            onDial={async (addr, proto) => {
              markCalling([{ id: addr, name: addr, protocol: proto }]);
              await actions.dial(addr, proto);
            }}
            onClose={() => setInviteOpen(false)}
          />
        </Suspense>
      )}
    </div>
  );
};

const styles: Record<string, CSSProperties> = {
  cmdStrip: {
    minHeight: 'var(--cmdbar-h)',
    backgroundColor: 'var(--surface-panel)',
    borderBottom: '1px solid var(--border-default)',
    padding: '3px 8px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    flexWrap: 'wrap',
    flexShrink: 0,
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
  workbenchBody: { padding: 8 },
  dropBanner: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    padding: '8px 12px',
    backgroundColor: 'var(--badge-sky-bg)',
    border: '1px dashed var(--badge-sky-border)',
    color: 'var(--badge-sky-text)',
    fontSize: 12,
    fontWeight: 600,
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
