import { memo, useMemo, useState, type CSSProperties, type FC } from 'react';
import {
  Plus,
  Search,
  X,
} from 'lucide-react';
import { StatusDot, type DotState } from '@/components/StatusDot';
import { ContextMenu, useContextMenu } from '@/components/context-menu';
import { buildConferenceMenuItems } from '@/components/context-menu/contextMenuActions';
import { usePaneHeight } from '@/hooks';
import { MCU_RESIZE_BOUNDS, MOSAICS, STORAGE_KEYS, type ConferenceSummary, type McuInfo, type VinteoLicenseSummary, type VinteoSystemStatus } from '@/types/vinteo';

function mcuDotState(m: McuInfo): { state: DotState; label: string } {
  if (m.status?.ok === true) return { state: 'online', label: `Trực tuyến${m.status.version ? ` (v${m.status.version})` : ''}` };
  if (m.status?.ok === null || m.status?.ok === undefined) return { state: 'connecting', label: 'Đang kết nối MCU...' };
  if (m.status?.error) return { state: 'error', label: `Lỗi: ${m.status.error}` };
  return { state: 'disconnected', label: 'Ngoại tuyến' };
}

export interface ClusterSidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  mcus: McuInfo[];
  selectedMcu: string;
  onSelectMcu: (id: string) => void;
  conferences: ConferenceSummary[];
  selectedConf: string;
  onSelectConf: (id: string) => void;
  onCreateConf?: () => void;
  onRefresh?: () => void;
  busy?: boolean;
  systemStatus?: VinteoSystemStatus | null;
  licenseSummary?: VinteoLicenseSummary | null;
  onConfAction?: {
    startStop: (confId: string, on: boolean) => void;
    lock: (confId: string, locked: boolean) => void;
    openBannerOverlay: (confId: string) => void;
    openSettings: (confId: string) => void;
    deleteConf: (confId: string) => void;
  };
}

const ClusterSidebarComponent: FC<ClusterSidebarProps> = ({
  mcus,
  selectedMcu,
  onSelectMcu,
  conferences,
  selectedConf,
  onSelectConf,
  onCreateConf,
  systemStatus,
  onConfAction,
}) => {
  const { menuState, openMenu, closeMenu } = useContextMenu();
  const { height: mcuHeight, reset: resetMcuHeight, onPointerDown: onMcuResizeDown } = usePaneHeight(
    STORAGE_KEYS.mcuHeight,
    MCU_RESIZE_BOUNDS
  );
  const [mcuQuery, setMcuQuery] = useState('');
  const [confQuery, setConfQuery] = useState('');
  const [filterMode, setFilterMode] = useState<'active' | 'all'>('all');

  const activeConfs = useMemo(() => conferences.filter((c) => c.active), [conferences]);
  const visibleConfs = useMemo(() => {
    const base = filterMode === 'active' ? activeConfs : conferences;
    const q = confQuery.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (c) =>
        String(c.name || '').toLowerCase().includes(q) ||
        String(c.number || c.id || '').toLowerCase().includes(q)
    );
  }, [conferences, activeConfs, filterMode, confQuery]);

  const visibleMcus = useMemo(() => {
    const q = mcuQuery.trim().toLowerCase();
    if (!q) return mcus;
    return mcus.filter(
      (m) =>
        String(m.name || m.id).toLowerCase().includes(q) ||
        String(m.host || '').toLowerCase().includes(q)
    );
  }, [mcus, mcuQuery]);

  return (
    <aside className="cockpit-left">
      <div style={styles.mcuSection} data-rmx-pane="mcu">
        <div className="rmx-pane-header">
          <span style={styles.paneTitle}>
            <span>MÁY CHỦ MCU ({mcus.length})</span>
          </span>
        </div>

        <div className="rmx-pane-toolbar" style={{ gap: 4, padding: '4px 6px' }}>
          <div className="ops-search-box" style={{ flex: 1, height: 22 }}>
            <Search size={11} color="var(--text-dim)" />
            <input
              className="ops-bare-input"
              style={{ fontSize: 11 }}
              aria-label="Tìm máy chủ MCU"
              placeholder="Tìm node, IP..."
              value={mcuQuery}
              onChange={(e) => setMcuQuery(e.target.value)}
            />
            {mcuQuery && (
              <button type="button" aria-label="Xóa tìm kiếm MCU" className="ops-search-clear" onClick={() => setMcuQuery('')}>
                <X size={11} />
              </button>
            )}
          </div>
        </div>

        <div style={{ height: mcuHeight ?? MCU_RESIZE_BOUNDS.defaultHeight, overflowY: 'auto', overflowX: 'auto' }}>
              <table className="rmx-table rmx-grid">
                <thead>
                  <tr>
                    <th>Tên máy chủ</th>
                    <th>Địa chỉ</th>
                    <th style={{ width: 52, textAlign: 'right' }}>Tải</th>
                    <th>Phiên bản</th>
                    <th>Trạng thái</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleMcus.map((m) => {
                    const isSel = m.id === selectedMcu;
                    const { state, label } = mcuDotState(m);
                    return (
                      <tr
                        key={m.id}
                        className={isSel ? 'rmx-row--selected' : ''}
                        style={{ cursor: 'pointer' }}
                        title={`${label} — Nhấp để chọn / bỏ chọn máy chủ MCU`}
                        onClick={() => onSelectMcu(isSel ? '' : m.id)}
                      >
                        <td style={{ fontWeight: 700, whiteSpace: 'nowrap' }}>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                            <StatusDot state={state} size={7} pulse={state === 'online'} title={label} />
                            {m.name || m.id}
                          </span>
                        </td>
                        <td className="ops-mono" style={{ fontSize: 10, color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                          {m.host || '—'}
                        </td>
                        <td className="ops-mono ops-tabular" style={{ fontSize: 10.5, textAlign: 'right', whiteSpace: 'nowrap' }}>
                          {isSel && systemStatus ? `${systemStatus.cpuPct}%` : '—'}
                        </td>
                        <td className="ops-mono" style={{ fontSize: 10, color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                          {m.status?.version || (isSel ? systemStatus?.version : undefined) || '—'}
                        </td>
                        <td style={{ fontSize: 10.5, whiteSpace: 'nowrap', color: state === 'online' ? 'var(--text-success)' : state === 'error' ? 'var(--status-danger)' : 'var(--text-muted)' }}>
                          {state === 'online' ? 'Trực tuyến' : state === 'connecting' ? 'Đang nối' : state === 'error' ? 'Lỗi' : 'Ngoại tuyến'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
      </div>

      <div
        role="separator"
        aria-orientation="horizontal"
        aria-label="Điều chỉnh chiều cao MCUs và Conferences"
        title="Kéo để thay đổi chiều cao · Nháy đúp để khôi phục mặc định"
        className="rmx-h-resizer"
        onDoubleClick={resetMcuHeight}
        onPointerDown={onMcuResizeDown}
      >
        <div className="rmx-h-resizer-pill" />
      </div>

      {selectedMcu ? (
        <div style={styles.confSection} data-rmx-pane="conferences">
          <div className="rmx-pane-header">
            <span style={styles.paneTitle}>
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                PHÒNG HỌP ({filterMode === 'active' ? activeConfs.length : conferences.length})
              </span>
            </span>
          </div>

          <div className="rmx-pane-toolbar" style={{ padding: '4px 6px', gap: 4 }}>
            <div className="ops-search-box" style={{ flex: 1, height: 22 }}>
              <Search size={11} color="var(--text-dim)" />
              <input
                className="ops-bare-input"
                style={{ fontSize: 11 }}
                aria-label="Tìm phòng hội nghị"
                placeholder="Tìm phòng, số..."
                value={confQuery}
                onChange={(e) => setConfQuery(e.target.value)}
              />
              {confQuery && (
                <button type="button" aria-label="Xóa tìm kiếm phòng họp" className="ops-search-clear" onClick={() => setConfQuery('')}>
                  <X size={11} />
                </button>
              )}
            </div>
            <button
              type="button"
              className="ops-icon-btn"
              style={{ width: 22, height: 22, flexShrink: 0 }}
              onClick={onCreateConf}
              title="Tạo phòng hội nghị mới"
              aria-label="Tạo phòng hội nghị mới"
            >
              <Plus size={12} />
            </button>
          </div>

          <div className="ops-workbench-tabs" style={{ padding: '0 4px' }}>
            <button
              type="button"
              className={`ops-workbench-tab${filterMode === 'active' ? ' ops-workbench-tab--active' : ''}`}
              style={{ flex: 1, justifyContent: 'center', height: 24, fontSize: 11 }}
              onClick={() => setFilterMode('active')}
            >
              Đang họp ({activeConfs.length})
            </button>
            <button
              type="button"
              className={`ops-workbench-tab${filterMode === 'all' ? ' ops-workbench-tab--active' : ''}`}
              style={{ flex: 1, justifyContent: 'center', height: 24, fontSize: 11 }}
              onClick={() => setFilterMode('all')}
            >
              Tất cả ({conferences.length})
            </button>
          </div>

          <div
            style={{ flex: 1, minHeight: 0, overflow: 'auto' }}
            onContextMenu={(e) => {
              if ((e.target as HTMLElement).closest('tbody tr') || !onCreateConf) return;
              openMenu(e, [
                { id: 'conf-empty-new', label: 'Tạo phòng hội nghị mới', icon: <Plus size={13} color="var(--text-success)" />, onSelect: onCreateConf },
              ]);
            }}
          >
            {visibleConfs.length === 0 ? (
              <div style={styles.emptyState}>
                {filterMode === 'active' ? 'Chưa có phòng nào đang họp.' : 'Không tìm thấy phòng hội nghị.'}
              </div>
            ) : (
              <table className="rmx-table rmx-grid">
                <thead>
                  <tr>
                    <th>Tên phòng</th>
                    <th>Số phòng</th>
                    <th style={{ textAlign: 'right' }}>Điểm cầu</th>
                    <th>Trạng thái</th>
                    <th>Bố cục</th>
                    <th>Khóa</th>
                    <th>Băng thông</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleConfs.map((c) => {
                    const id = String(c.id);
                    const isOpen = String(selectedConf) === id;
                    return (
                      <tr
                        key={id}
                        className={isOpen ? 'rmx-row--selected' : ''}
                        style={{ cursor: 'pointer' }}
                        onClick={() => onSelectConf(isOpen ? '' : id)}
                        onContextMenu={(e) => {
                          openMenu(
                            e,
                            buildConferenceMenuItems(c, {
                              onCopyAlias: () => {
                                void navigator.clipboard?.writeText(String(c.number || id));
                              },
                              onStartStop: (on) => onConfAction?.startStop(id, on),
                              onLockToggle: (locked) => onConfAction?.lock(id, locked),
                              onOpenBannerOverlay: () => onConfAction?.openBannerOverlay(id),
                              onOpenSettings: () => onConfAction?.openSettings(id),
                              onDelete: () => onConfAction?.deleteConf(id),
                            })
                          );
                        }}
                      >
                        <td style={{ fontWeight: 600, whiteSpace: 'nowrap' }} title={c.name || id}>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                            <StatusDot state={c.active ? 'online' : 'disconnected'} size={7} pulse={!!c.active} />
                            <span>{c.name || id}</span>
                          </span>
                        </td>
                        <td className="ops-mono" style={{ fontSize: 10.5, color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                          {c.number || id}
                        </td>
                        <td className="ops-mono ops-tabular" style={{ textAlign: 'right', fontSize: 10.5 }}>
                          {c.onlineCount ?? 0}
                        </td>
                        <td style={{ fontSize: 10.5, whiteSpace: 'nowrap', color: c.active ? 'var(--text-success)' : 'var(--text-dim)' }}>
                          {c.active ? 'Đang họp' : 'Chờ'}
                        </td>
                        <td className="ops-mono" style={{ fontSize: 10.5, color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>
                          {c.layout ? MOSAICS[c.layout]?.label || c.layout : 'Tự động'}
                        </td>
                        <td style={{ fontSize: 10.5, color: c.locked || c.openConference === false ? 'var(--badge-amber-text)' : 'var(--text-dim)', whiteSpace: 'nowrap' }}>
                          {c.locked || c.openConference === false ? (c.pin ? `Khóa · PIN` : 'Khóa') : c.pin ? 'PIN' : 'Mở'}
                        </td>
                        <td className="ops-mono" style={{ fontSize: 10.5, color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                          {c.anonymousBandwidth
                            ? `${c.anonymousBandwidth}k`
                            : c.maxBandwidthTx || c.maxBandwidthRx
                              ? `${c.maxBandwidthTx ?? '—'}/${c.maxBandwidthRx ?? '—'}`
                              : '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      ) : (
        <div style={styles.emptyState}>
          Nhấp vào một MCU ở trên để hiện danh sách hội nghị.
        </div>
      )}
      <ContextMenu open={menuState.open} x={menuState.x} y={menuState.y} items={menuState.items} onClose={closeMenu} />
    </aside>
  );
};

export const ClusterSidebar = memo(ClusterSidebarComponent);

const styles: Record<string, CSSProperties> = {
  collapsedWrap: { display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '8px 4px', gap: 8 },
  collapsedBadge: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: 2,
    padding: '5px 4px',
    backgroundColor: 'var(--badge-sky-bg)',
    border: '1px solid var(--badge-sky-border)',
    color: 'var(--badge-sky-text)',
    width: 32,
  },
  mcuSection: { display: 'flex', flexDirection: 'column', flexShrink: 0 },
  confSection: { flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' },
  paneTitle: { display: 'inline-flex', alignItems: 'center', gap: 5, minWidth: 0 },
  roomList: { flex: 1, minHeight: 0, overflowY: 'auto', padding: '4px 6px', display: 'flex', flexDirection: 'column', gap: 2 },
  roomCard: { padding: '5px 7px', alignItems: 'center' },
  roomNameRow: { display: 'flex', alignItems: 'center', gap: 5, minWidth: 0 },
  roomName: { fontSize: 11.5, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' },
  roomAlias: { fontSize: 10, color: 'var(--text-dim)', marginTop: 1, paddingLeft: 12, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' },
  countPill: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 3,
    padding: '1px 5px',
    fontSize: 10,
    fontWeight: 700,
    backgroundColor: 'var(--surface-sub)',
    border: '1px solid var(--border-subtle)',
    color: 'var(--text-secondary)',
  },
  recDot: {
    width: 6,
    height: 6,
    borderRadius: '50%',
    backgroundColor: 'var(--status-danger)',
    boxShadow: '0 0 0 2px var(--status-danger-ring)',
    flexShrink: 0,
  },
  emptyState: { padding: '16px 10px', textAlign: 'center', fontSize: 11.5, color: 'var(--text-muted)' },
};
