import { memo, useMemo, useState, type CSSProperties, type FC } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Cpu,
  PanelLeft,
  Plus,
  Radio,
  RefreshCw,
  Search,
  Users,
  X,
} from 'lucide-react';
import { StatusDot, type DotState } from '@/components/StatusDot';
import type { ConferenceSummary, McuInfo } from '@/types/vinteo';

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
}

const ClusterSidebarComponent: FC<ClusterSidebarProps> = ({
  collapsed,
  onToggleCollapse,
  mcus,
  selectedMcu,
  onSelectMcu,
  conferences,
  selectedConf,
  onSelectConf,
  onCreateConf,
  onRefresh,
  busy,
}) => {
  const [mcuOpen, setMcuOpen] = useState(true);
  const [mcuQuery, setMcuQuery] = useState('');
  const [confQuery, setConfQuery] = useState('');
  const [filterMode, setFilterMode] = useState<'active' | 'all'>('all');

  const currentMcuObj = useMemo(() => mcus.find((m) => m.id === selectedMcu), [mcus, selectedMcu]);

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

  if (collapsed) {
    return (
      <aside className="cockpit-left cockpit-left--collapsed" style={styles.collapsedWrap}>
        <button type="button" className="ops-icon-btn" onClick={onToggleCollapse} title="Mở rộng thanh MCU">
          <PanelLeft size={14} />
        </button>
        <div style={styles.collapsedBadge} title={`${activeConfs.length} phòng đang họp`}>
          <Radio size={13} color="var(--text-accent)" />
          <span style={{ fontSize: 10, fontWeight: 700 }}>{activeConfs.length}</span>
        </div>
        <button type="button" className="ops-icon-btn" onClick={onRefresh} title="Làm mới danh sách">
          <RefreshCw size={13} className={busy ? 'ops-spin' : ''} />
        </button>
        <div style={{ flex: 1 }} />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 5, alignItems: 'center', paddingBottom: 8 }}>
          {mcus.map((m) => {
            const { state, label } = mcuDotState(m);
            return (
              <StatusDot
                key={m.id}
                state={state}
                size={8}
                pulse={state === 'online'}
                title={`${m.name || m.id} (${m.host || ''}) — ${label}`}
              />
            );
          })}
        </div>
      </aside>
    );
  }

  return (
    <aside className="cockpit-left">
      <div style={styles.mcuSection}>
        <div className="rmx-pane-header" style={{ cursor: 'pointer' }} onClick={() => setMcuOpen((v) => !v)}>
          <span style={styles.paneTitle}>
            {mcuOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
            <Cpu size={13} />
            <span>MCUS ({mcus.length})</span>
          </span>
          <button
            type="button"
            className="ops-btn ops-btn--xs ops-btn--ghost"
            style={{ width: 20, height: 20, padding: 0 }}
            onClick={(e) => {
              e.stopPropagation();
              onRefresh?.();
            }}
            title="Làm mới trạng thái MCU"
          >
            <RefreshCw size={11} className={busy ? 'ops-spin' : ''} />
          </button>
        </div>

        {mcuOpen && (
          <>
            {mcus.length > 3 && (
              <div className="rmx-pane-toolbar">
                <div className="ops-search-box" style={{ flex: 1, height: 23 }}>
                  <Search size={11} color="var(--text-dim)" />
                  <input
                    className="ops-bare-input"
                    style={{ fontSize: 11 }}
                    placeholder="Tìm MCU, IP..."
                    value={mcuQuery}
                    onChange={(e) => setMcuQuery(e.target.value)}
                  />
                  {mcuQuery && (
                    <button type="button" className="ops-search-clear" onClick={() => setMcuQuery('')}>
                      <X size={11} />
                    </button>
                  )}
                </div>
              </div>
            )}
            <div style={{ maxHeight: 148, overflowY: 'auto', overflowX: 'auto', borderBottom: '1px solid var(--border-default)' }}>
              <table className="rmx-table">
                <thead>
                  <tr>
                    <th>Tên</th>
                    <th>Địa chỉ</th>
                    <th>Loại</th>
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
                        title={`${label} — Nhấp để ${isSel ? 'ẩn' : 'hiện'} danh sách hội nghị`}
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
                        <td style={{ whiteSpace: 'nowrap' }}>
                          <span className="ops-badge" style={{ fontWeight: 600, borderColor: 'var(--border-default)' }}>
                            {m.vendor || m.kind || 'Vinteo'}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {selectedMcu ? (
        <div style={styles.confSection}>
          <div className="rmx-pane-header">
            <span style={styles.paneTitle}>
              <Radio size={13} color="var(--text-accent)" />
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {currentMcuObj ? `${currentMcuObj.name || currentMcuObj.id} · Hội nghị` : 'Conferences'} ({activeConfs.length})
              </span>
            </span>
            <button
              type="button"
              className="ops-btn ops-btn--xs ops-btn--ghost"
              style={{ width: 20, height: 20, padding: 0 }}
              onClick={onCreateConf}
              title="Tạo phòng hội nghị mới"
            >
              <Plus size={13} />
            </button>
          </div>

          <div className="rmx-pane-toolbar" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 5 }}>
            <div className="ops-search-box" style={{ height: 25 }}>
              <Search size={12} color="var(--text-dim)" />
              <input
                className="ops-bare-input"
                style={{ fontSize: 11.5 }}
                placeholder="Tìm phòng, số..."
                value={confQuery}
                onChange={(e) => setConfQuery(e.target.value)}
              />
              {confQuery && (
                <button type="button" className="ops-search-clear" onClick={() => setConfQuery('')}>
                  <X size={11} />
                </button>
              )}
            </div>

            <div className="ops-segmented" style={{ width: '100%' }}>
              <button
                type="button"
                className={`ops-segmented__btn${filterMode === 'active' ? ' ops-segmented__btn--active' : ''}`}
                style={{ flex: 1 }}
                onClick={() => setFilterMode('active')}
              >
                Đang họp ({activeConfs.length})
              </button>
              <button
                type="button"
                className={`ops-segmented__btn${filterMode === 'all' ? ' ops-segmented__btn--active' : ''}`}
                style={{ flex: 1 }}
                onClick={() => setFilterMode('all')}
              >
                Tất cả ({conferences.length})
              </button>
            </div>
          </div>

          <div style={styles.roomList}>
            {visibleConfs.length === 0 ? (
              <div style={styles.emptyState}>
                {filterMode === 'active' ? 'Chưa có phòng nào đang họp.' : 'Không tìm thấy phòng hội nghị.'}
              </div>
            ) : (
              visibleConfs.map((c) => {
                const id = String(c.id);
                const isOpen = String(selectedConf) === id;
                return (
                  <div
                    key={id}
                    className={`ops-rail-room${isOpen ? ' ops-rail-room--open' : ''}`}
                    style={styles.roomCard}
                    onClick={() => onSelectConf(id)}
                  >
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={styles.roomNameRow}>
                        <StatusDot state={c.active ? 'online' : 'disconnected'} size={7} pulse={!!c.active} title={c.active ? 'Đang họp' : 'Chưa bật'} />
                        <span style={styles.roomName} title={c.name}>{c.name || id}</span>
                        {c.recording && <span style={styles.recDot} title="Đang ghi hình" />}
                      </div>
                      <div className="ops-mono" style={styles.roomAlias}>
                        {c.number || id}
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                      <span style={styles.countPill} title="Đang kết nối">
                        <Users size={10} />
                        <span className="ops-tabular">{c.onlineCount ?? 0}</span>
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      ) : (
        <div style={styles.emptyState}>
          Nhấp vào một MCU ở trên để hiện danh sách hội nghị.
        </div>
      )}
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
