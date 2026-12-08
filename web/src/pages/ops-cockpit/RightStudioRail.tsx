import { memo, useState, type FC } from 'react';
import { Check, FileText, Play, X } from 'lucide-react';
import { DirectoryTreePanel } from '@/features/directory';
import { GroupsTreePanel } from '@/features/groups';
import { LiveMonitorPanel } from '@/features/monitor';
import {
  MOSAICS,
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
  parts: ParticipantInfo[];
  callingIds?: Set<string>;
  directory?: DirectoryEntry[];
  groups?: ConferenceGroupNode[];
  onGroupsChanged?: () => Promise<void>;
  sharedAddressbook?: SharedAddressbook;
  onAddressbookChanged?: () => Promise<void>;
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
  run: <T>(label: string, fn: () => Promise<T>) => Promise<T | null>;
}

const RightStudioRailComponent: FC<RightStudioRailProps> = ({
  mcuId,
  confId,
  conf,
  confs = EMPTY_CONFS,
  parts,
  callingIds,
  directory = EMPTY_DIR,
  groups = EMPTY_GROUPS,
  onGroupsChanged,
  sharedAddressbook = EMPTY_SHARED_AB,
  onAddressbookChanged,
  templates = EMPTY_TEMPLATES,
  touchMode = false,
  touchPick = null,
  onTouchPick,
  onInviteNumber,
  onInviteGroup,
  onDialAddress,
  onCancelCalling,
  onRunTemplate,
  onCloseRightRail,
  run,
}) => {
  const [tab, setTab] = useState<'directory' | 'groups' | 'templates'>('directory');
  const [runningTplId, setRunningTplId] = useState<string | null>(null);

  const totalGroups = groups.length;
  const totalContacts = (sharedAddressbook?.entries?.length || 0) + directory.length;

  return (
    <aside className="cockpit-right">
      <LiveMonitorPanel mcuId={mcuId} confId={confId} conf={conf} run={run} />

      <div style={{ flex: 1, minHeight: 220, display: 'flex', flexDirection: 'column' }}>
        <div className="rmx-pane-header">
          <span>Danh bạ · Nhóm · Mẫu họp</span>
          <button
            type="button"
            className="ops-btn ops-btn--xs ops-btn--ghost"
            style={{ width: 20, height: 20, padding: 0 }}
            onClick={onCloseRightRail}
            title="Ẩn thanh bên phải"
          >
            <X size={12} />
          </button>
        </div>

        <div className="rmx-pane-toolbar" style={{ paddingBottom: 4 }}>
          <div className="ops-segmented" style={{ width: '100%' }}>
            <button
              type="button"
              className={`ops-segmented__btn${tab === 'directory' ? ' ops-segmented__btn--active' : ''}`}
              style={{ flex: 1 }}
              onClick={() => setTab('directory')}
            >
              Danh bạ ({totalContacts})
            </button>
            <button
              type="button"
              className={`ops-segmented__btn${tab === 'groups' ? ' ops-segmented__btn--active' : ''}`}
              style={{ flex: 1 }}
              onClick={() => setTab('groups')}
            >
              Nhóm ({totalGroups})
            </button>
            <button
              type="button"
              className={`ops-segmented__btn${tab === 'templates' ? ' ops-segmented__btn--active' : ''}`}
              style={{ flex: 1 }}
              onClick={() => setTab('templates')}
            >
              Mẫu ({templates.length})
            </button>
          </div>
        </div>

        {tab === 'directory' && (
          <DirectoryTreePanel
            conf={conf}
            parts={parts}
            callingIds={callingIds}
            directory={directory}
            sharedAddressbook={sharedAddressbook}
            onAddressbookChanged={onAddressbookChanged}
            touchMode={touchMode}
            touchPick={touchPick}
            onTouchPick={onTouchPick}
            onInviteNumber={onInviteNumber}
            onDialAddress={onDialAddress}
            onCancelCalling={onCancelCalling}
          />
        )}

        {tab === 'groups' && (
          <GroupsTreePanel
            mcuId={mcuId}
            confId={confId}
            conf={conf}
            groups={groups}
            callingIds={callingIds}
            directory={directory}
            onGroupsChanged={onGroupsChanged}
            onInviteGroup={onInviteGroup}
            run={run}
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
                  <div key={tpl.id} className="rmx-entry-row">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0, flex: 1 }}>
                      <FileText size={12} color="var(--text-accent)" />
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                          <span style={{ fontSize: 11.5, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {tpl.name}
                          </span>
                          {tpl.autoRecord && <span className="ops-badge ops-badge--red">REC</span>}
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
    </aside>
  );
};

export const RightStudioRail = memo(RightStudioRailComponent);
