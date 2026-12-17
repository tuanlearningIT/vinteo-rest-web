import { memo, useState, type FC } from 'react';
import { Check, FileText, Play } from 'lucide-react';
import { ContextMenu, useContextMenu } from '@/components/context-menu';
import { buildTemplateMenuItems } from '@/components/context-menu/contextMenuActions';
import { DirectoryTreePanel } from '@/features/directory';
import { LiveMonitorPanel } from '@/features/monitor';
import { usePaneHeight } from '@/hooks';
import {
  MONITOR_RESIZE_BOUNDS,
  MOSAICS,
  STORAGE_KEYS,
  type ConferenceGroupNode,
  type ConferenceSummary,
  type DirectoryEntry,
  type DragPayload,
  type ParticipantInfo,
  type SharedAddressbook,
  type TemplateItem,
} from '@/types/vinteo';

const EMPTY_CONFS: ConferenceSummary[] = [];
const EMPTY_DIR: DirectoryEntry[] = [];
const EMPTY_GROUPS: ConferenceGroupNode[] = [];
const EMPTY_SHARED_AB: SharedAddressbook = { groups: [], entries: [] };
const EMPTY_TEMPLATES: TemplateItem[] = [];

export interface RightStudioRailProps {
  mcuId: string;
  confId: string;
  conf: ConferenceSummary | null;
  confs?: ConferenceSummary[];
  parts?: ParticipantInfo[];
  onlineIdSet?: Set<string>;
  callingIds?: Set<string>;
  directory?: DirectoryEntry[];
  groups?: ConferenceGroupNode[];
  onGroupsChanged?: () => Promise<void>;
  sharedAddressbook?: SharedAddressbook;
  templates?: TemplateItem[];
  touchMode?: boolean;
  touchPick?: DragPayload | null;
  onTouchPick?: (payload: DragPayload | null) => void;
  onInviteNumber?: (num: string) => void;
  onInviteGroup?: (groupId: string, label?: string) => void;
  onDialAddress?: (addr: string, proto: string) => void;
  onCancelCalling?: (id: string) => void;
  onRunTemplate?: (tpl: TemplateItem) => void | Promise<void>;
  onCloseRightRail?: () => void;
  backgroundUrl?: string;
  run: <T>(label: string, fn: () => Promise<T>) => Promise<T | null>;
}

const RightStudioRailComponent: FC<RightStudioRailProps> = ({
  mcuId,
  confId,
  conf,
  confs = EMPTY_CONFS,
  parts,
  onlineIdSet,
  callingIds,
  directory = EMPTY_DIR,
  groups = EMPTY_GROUPS,
  sharedAddressbook = EMPTY_SHARED_AB,
  templates = EMPTY_TEMPLATES,
  touchMode = false,
  touchPick = null,
  onTouchPick,
  onInviteNumber,
  onInviteGroup,
  onDialAddress,
  onRunTemplate,
  backgroundUrl,
  run,
}) => {
  const [tab, setTab] = useState<'directory' | 'templates'>('directory');
  const [runningTplId, setRunningTplId] = useState<string | null>(null);
  const { height: monitorHeight, reset: resetMonitorHeight, onPointerDown: onMonitorResizeDown } = usePaneHeight(
    STORAGE_KEYS.monitorHeight,
    MONITOR_RESIZE_BOUNDS
  );
  const { menuState, openMenu, closeMenu } = useContextMenu();

  const totalContacts = (sharedAddressbook?.entries?.length || 0) + directory.length + groups.length;

  return (
    <aside className="cockpit-right">
      <LiveMonitorPanel mcuId={mcuId} confId={confId} conf={conf} videoHeight={monitorHeight ?? undefined} backgroundUrl={backgroundUrl} run={run} />

      <div
        role="separator"
        aria-orientation="horizontal"
        aria-label="Điều chỉnh chiều cao khung Giám sát và Danh bạ"
        title="Kéo để thay đổi chiều cao · Nháy đúp để khôi phục mặc định"
        className="rmx-h-resizer"
        onDoubleClick={resetMonitorHeight}
        onPointerDown={onMonitorResizeDown}
      >
        <div className="rmx-h-resizer-pill" />
      </div>

      <div data-rmx-pane="directory" style={{ flex: 1, minHeight: 160, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        <div className="rmx-pane-header">
          <span>Danh bạ & Mẫu họp</span>
        </div>

        <div className="ops-workbench-tabs" style={{ padding: '0 6px' }}>
          <button
            type="button"
            className={`ops-workbench-tab${tab === 'directory' ? ' ops-workbench-tab--active' : ''}`}
            style={{ flex: 1, justifyContent: 'center', height: 26, fontSize: 11.5 }}
            onClick={() => setTab('directory')}
          >
            Danh bạ ({totalContacts})
          </button>
          <button
            type="button"
            className={`ops-workbench-tab${tab === 'templates' ? ' ops-workbench-tab--active' : ''}`}
            style={{ flex: 1, justifyContent: 'center', height: 26, fontSize: 11.5 }}
            onClick={() => setTab('templates')}
          >
            Mẫu ({templates.length})
          </button>
        </div>

        {tab === 'directory' && (
          <DirectoryTreePanel
            mcuId={mcuId}
            conf={conf}
            parts={parts}
            onlineIdSet={onlineIdSet}
            callingIds={callingIds}
            directory={directory}
            groups={groups}
            sharedAddressbook={sharedAddressbook}
            touchMode={touchMode}
            touchPick={touchPick}
            onTouchPick={onTouchPick}
            onInviteNumber={onInviteNumber}
            onInviteGroup={onInviteGroup}
            onDialAddress={onDialAddress}
          />
        )}

        {tab === 'templates' && (
          <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: 6, display: 'flex', flexDirection: 'column', gap: 4 }}>
            {templates.length === 0 ? (
              <div style={{ padding: '18px 10px', textAlign: 'center', fontSize: 11.5, color: 'var(--text-muted)', lineHeight: 1.5 }}>
                Chưa có mẫu cuộc họp nào. Vào <b>Quản trị → Mẫu cuộc họp</b> để tạo kịch bản chạy nhanh.
              </div>
            ) : (
              templates.map((tpl) => {
                const layoutLabel = tpl.mosaic ? MOSAICS[tpl.mosaic]?.label || tpl.mosaic : 'Tự động';
                const targetConfId = tpl.conf || confId;
                const sameMcu = !tpl.mcu || tpl.mcu === mcuId;
                const targetConf = sameMcu
                  ? confs.find((c) => String(c.id) === String(targetConfId)) ||
                    (String(targetConfId) === String(confId) ? conf : null)
                  : null;
                const isRoomRunning = !!targetConf?.active;
                const isStarting = runningTplId === tpl.id;
                const disabled = isRoomRunning || isStarting;
                return (
                  <div
                    key={tpl.id}
                    className="rmx-entry-row"
                    onContextMenu={(e) => {
                      openMenu(
                        e,
                        buildTemplateMenuItems(tpl, !disabled && !!onRunTemplate, {
                          onApply: () => {
                            if (disabled || !onRunTemplate) return;
                            setRunningTplId(tpl.id);
                            void Promise.resolve(onRunTemplate(tpl)).finally(() =>
                              setRunningTplId((cur) => (cur === tpl.id ? null : cur))
                            );
                          },
                        })
                      );
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0, flex: 1 }}>
                      <FileText size={12} color="var(--text-accent)" />
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                          <span style={{ fontSize: 11.5, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {tpl.name}
                          </span>
                        </div>
                        <div className="ops-mono" style={{ fontSize: 10, color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          Phòng: {tpl.conf || 'Hiện tại'} · {layoutLabel}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      className={`ops-btn ops-btn--xs ${isRoomRunning ? 'ops-btn--emerald-soft' : 'ops-btn--primary'}`}
                      disabled={disabled}
                      title={
                        isRoomRunning
                          ? `Phòng ${targetConf?.number || targetConfId} đang hoạt động`
                          : `Khởi chạy mẫu ${tpl.name}`
                      }
                      onClick={async () => {
                        if (disabled || !onRunTemplate) return;
                        setRunningTplId(tpl.id);
                        try {
                          await onRunTemplate(tpl);
                        } finally {
                          setRunningTplId((cur) => (cur === tpl.id ? null : cur));
                        }
                      }}
                    >
                      {isRoomRunning ? (
                        <>
                          <Check size={10} /> Đang chạy
                        </>
                      ) : (
                        <>
                          <Play size={10} /> {isStarting ? 'Đang mở...' : 'Chạy'}
                        </>
                      )}
                    </button>
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>
      <ContextMenu open={menuState.open} x={menuState.x} y={menuState.y} items={menuState.items} onClose={closeMenu} />
    </aside>
  );
};

export const RightStudioRail = memo(RightStudioRailComponent);
