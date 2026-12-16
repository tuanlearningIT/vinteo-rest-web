import { useCallback, useMemo, useState, type FC } from 'react';
import {
  CalendarDays,
  Clock,
  Copy,
  ExternalLink,
  Loader2,
  Play,
  RefreshCw,
  Search,
  Trash2,
  Users,
} from 'lucide-react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { ContextMenu, useContextMenu } from '@/components/context-menu';
import { useSchedulesQuery } from '@/queries/useSchedulesQuery';
import { queryClient } from '@/queries/queryClient';
import { queryKeys } from '@/queries/queryKeys';
import { opsApi } from '@/services/opsApi';
import { useOpsStore } from '@/stores/useOpsStore';
import { MOSAICS, type ConferenceSummary, type ScheduleItem, type ScheduleStatus } from '@/types/vinteo';
import { getErrorMessage } from '@/utils/formatters';

export interface SchedulerViewProps {
  mcuId: string;
  confs: ConferenceSummary[];
  say: (msg: string, level?: 'info' | 'warn' | 'error') => void;
  onOpenCalendar?: () => void;
  onClose?: () => void;
}

const STATUS_LABELS: Record<ScheduleStatus, { label: string; badge: string }> = {
  pending: { label: 'Đã lên lịch', badge: 'ops-badge--sky' },
  running: { label: 'Đang diễn ra', badge: 'ops-badge--emerald' },
  completed: { label: 'Hoàn tất', badge: '' },
  missed: { label: 'Bỏ lỡ', badge: 'ops-badge--amber' },
  error: { label: 'Lỗi', badge: 'ops-badge--red' },
};

function fmtDateTime(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('vi-VN', {
    hour12: false,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function fmtDuration(startIso?: string, endIso?: string): string {
  if (!startIso || !endIso) return '';
  const ms = new Date(endIso).getTime() - new Date(startIso).getTime();
  if (!Number.isFinite(ms) || ms <= 0) return '';
  const mins = Math.round(ms / 60_000);
  if (mins < 60) return `${mins} phút`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m > 0 ? `${h} giờ ${m} phút` : `${h} giờ`;
}

export const SchedulerView: FC<SchedulerViewProps> = ({ confs, say, onOpenCalendar, onClose }) => {
  const { data: schedules = [], isFetching, refetch } = useSchedulesQuery(true);
  const openRoom = useOpsStore((s) => s.openRoom);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [runningId, setRunningId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ScheduleItem | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { menuState, openMenu, closeMenu } = useContextMenu();

  const confMap = useMemo(() => {
    const m = new Map<string, ConferenceSummary>();
    for (const c of confs) {
      m.set(String(c.id), c);
      if (c.number) m.set(String(c.number), c);
    }
    return m;
  }, [confs]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return schedules.filter((s) => {
      if (statusFilter !== 'all' && (s.status || 'pending') !== statusFilter) return false;
      if (!q) return true;
      const confObj = confMap.get(String(s.conf));
      return `${s.title} ${s.conf} ${confObj?.name || ''}`.toLowerCase().includes(q);
    });
  }, [confMap, schedules, search, statusFilter]);

  const handleRunNow = useCallback(
    async (s: ScheduleItem) => {
      if (runningId) return;
      setError(null);
      setRunningId(s.id);
      try {
        await opsApi.runScheduleNow(s.id);
        say(`Đã kích hoạt lịch họp "${s.title}"`);
        void queryClient.invalidateQueries({ queryKey: queryKeys.schedules });
      } catch (err) {
        setError(getErrorMessage(err));
      } finally {
        setRunningId(null);
      }
    },
    [runningId, say]
  );

  const handleOpenRoom = useCallback(
    (s: ScheduleItem) => {
      const c = confMap.get(String(s.conf));
      if (c) openRoom(String(c.id));
      onClose?.();
    },
    [confMap, onClose, openRoom]
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, flex: 1, minHeight: 0 }}>
      {error && <div className="ops-error-box">{error}</div>}

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontWeight: 700, fontSize: 13 }}>
            Danh sách lịch họp tự động (kiểm tra mỗi 15 giây)
          </span>
          <span className="ops-badge">{filtered.length} lịch</span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <div className="ops-search-box" style={{ width: 210, height: 26 }}>
            <Search size={12} color="var(--text-dim)" />
            <input
              className="ops-bare-input"
              placeholder="Tìm cuộc họp, phòng..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <select
            className="ops-select ops-select--sm"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Lọc trạng thái"
          >
            <option value="all">Tất cả trạng thái</option>
            <option value="pending">Đã lên lịch</option>
            <option value="running">Đang diễn ra</option>
            <option value="completed">Hoàn tất</option>
            <option value="missed">Bỏ lỡ</option>
            <option value="error">Lỗi</option>
          </select>

          <button
            type="button"
            className="ops-btn ops-btn--sm"
            disabled={isFetching}
            onClick={() => void refetch()}
          >
            <RefreshCw size={12} className={isFetching ? 'ops-spin' : ''} /> Làm mới
          </button>

          {onOpenCalendar && (
            <button
              type="button"
              className="ops-btn ops-btn--sm ops-btn--primary"
              title="Mở Lịch họp (Calendar) để xem lưới lịch và đặt lịch mới"
              onClick={() => {
                onClose?.();
                onOpenCalendar();
              }}
            >
              <CalendarDays size={13} /> Mở Lịch họp (Calendar)
            </button>
          )}
        </div>
      </div>

      <div className="rmx-table-wrap" style={{ flex: 1, minHeight: 200, overflow: 'auto' }}>
        <table className="rmx-table rmx-grid">
          <thead>
            <tr>
              <th>Tên cuộc họp</th>
              <th>Phòng họp (MCU)</th>
              <th>Thời gian họp</th>
              <th>Bố cục &amp; Điểm cầu</th>
              <th>Chế độ tự động</th>
              <th>Trạng thái</th>
              <th style={{ textAlign: 'right' }}>Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={7} style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>
                  Chưa có lịch họp nào. Bấm &quot;Mở Lịch họp (Calendar)&quot; để đặt lịch mới.
                </td>
              </tr>
            ) : (
              filtered.map((s) => {
                const st = STATUS_LABELS[(s.status || 'pending') as ScheduleStatus] || STATUS_LABELS.pending;
                const confObj = confMap.get(String(s.conf));
                const dur = fmtDuration(s.startAt, s.endAt);
                const layoutLabel = s.mosaic ? MOSAICS[s.mosaic]?.label || s.mosaic : 'Tự động';
                return (
                  <tr
                    key={s.id}
                    onContextMenu={(e) =>
                      openMenu(e, [
                        {
                          id: 'sch-run',
                          label: 'Mở phòng & Chạy ngay',
                          icon: <Play size={13} color="var(--text-success)" />,
                          disabled: runningId === s.id,
                          onSelect: () => void handleRunNow(s),
                        },
                        {
                          id: 'sch-open',
                          label: 'Vào điều hành phòng',
                          icon: <ExternalLink size={13} color="var(--text-accent)" />,
                          disabled: !confObj,
                          onSelect: () => handleOpenRoom(s),
                        },
                        {
                          id: 'sch-copy',
                          label: 'Sao chép tên & phòng',
                          icon: <Copy size={13} color="var(--text-muted)" />,
                          onSelect: () => void navigator.clipboard?.writeText(`${s.title} (${s.conf})`),
                        },
                        ...(onOpenCalendar
                          ? [
                              {
                                id: 'sch-cal',
                                label: 'Mở Lịch họp (Calendar)',
                                icon: <CalendarDays size={13} color="var(--text-accent)" />,
                                dividerBefore: true,
                                onSelect: () => {
                                  onClose?.();
                                  onOpenCalendar();
                                },
                              },
                            ]
                          : []),
                        {
                          id: 'sch-del',
                          label: 'Xóa lịch họp',
                          icon: <Trash2 size={13} color="var(--status-danger)" />,
                          danger: true,
                          dividerBefore: true,
                          onSelect: () => setDeleteTarget(s),
                        },
                      ])
                    }
                  >
                    <td style={{ fontWeight: 700 }}>{s.title}</td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{confObj?.name || s.conf}</div>
                      <div className="ops-mono" style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
                        #{s.conf}
                      </div>
                    </td>
                    <td>
                      <div className="ops-mono" style={{ fontSize: 11 }}>{fmtDateTime(s.startAt)}</div>
                      {(s.endAt || dur) && (
                        <div className="ops-mono" style={{ fontSize: 10.5, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 4 }}>
                          <Clock size={10} />
                          {s.endAt ? fmtDateTime(s.endAt) : ''}
                          {dur ? ` (${dur})` : ''}
                        </div>
                      )}
                    </td>
                    <td>
                      <div>{layoutLabel}</div>
                      <div style={{ fontSize: 10.5, color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                        <Users size={10} /> {s.participants?.length ?? 0} điểm cầu
                      </div>
                    </td>
                    <td style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                      {s.autoEnd ? 'Tự tắt khi hết giờ' : 'Giữ phòng mở'}
                    </td>
                    <td>
                      <span className={`ops-badge ${st.badge}`}>{st.label}</span>
                    </td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <div style={{ display: 'inline-flex', gap: 4 }}>
                        <button
                          type="button"
                          className="ops-btn ops-btn--xs ops-btn--emerald-soft"
                          disabled={runningId === s.id}
                          title="Chạy lịch họp ngay"
                          onClick={() => void handleRunNow(s)}
                        >
                          {runningId === s.id ? <Loader2 size={11} className="ops-spin" /> : <Play size={11} />}
                        </button>
                        <button
                          type="button"
                          className="ops-btn ops-btn--xs ops-btn--red-soft"
                          title="Xóa lịch họp"
                          onClick={() => setDeleteTarget(s)}
                        >
                          <Trash2 size={11} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <ContextMenu open={menuState.open} x={menuState.x} y={menuState.y} items={menuState.items} onClose={closeMenu} />

      {deleteTarget && (
        <ConfirmDialog
          title="Xóa lịch họp"
          message={`Bạn có chắc chắn muốn xóa lịch họp "${deleteTarget.title}"?`}
          confirmLabel="Xóa lịch"
          danger
          onCancel={() => setDeleteTarget(null)}
          onConfirm={async () => {
            const target = deleteTarget;
            try {
              await opsApi.deleteSchedule(target.id);
              setDeleteTarget(null);
              void queryClient.invalidateQueries({ queryKey: queryKeys.schedules });
            } catch (err) {
              setDeleteTarget(null);
              setError(getErrorMessage(err));
            }
          }}
        />
      )}
    </div>
  );
};

export default SchedulerView;
