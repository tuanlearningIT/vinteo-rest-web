import { useCallback, useEffect, useMemo, useState, type FC, type FormEvent } from 'react';
import {
  CalendarDays,
  Clock,
  Copy,
  ExternalLink,
  Loader2,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Save,
  Search,
  Server,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { ContextMenu, useContextMenu } from '@/components/context-menu';
import { useSchedulesQuery } from '@/queries/useSchedulesQuery';
import { queryClient } from '@/queries/queryClient';
import { queryKeys } from '@/queries/queryKeys';
import { opsApi } from '@/services/opsApi';
import { useOpsStore } from '@/stores/useOpsStore';
import {
  MOSAICS,
  type ConferenceSummary,
  type ScheduleItem,
  type ScheduleStatus,
  type VinteoScheduleItem,
} from '@/types/vinteo';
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

function defaultStartLocal(offsetMin = 15): string {
  const d = new Date(Date.now() + offsetMin * 60_000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export const SchedulerView: FC<SchedulerViewProps> = ({ mcuId, confs, say, onOpenCalendar, onClose }) => {
  const [modeTab, setModeTab] = useState<'mcu' | 'console'>('mcu');

  // --- MCU Native Vinteo Schedules State ---
  const [mcuSchedules, setMcuSchedules] = useState<VinteoScheduleItem[]>([]);
  const [mcuLoading, setMcuLoading] = useState(false);
  const [mcuSaving, setMcuSaving] = useState(false);
  const [mcuEditing, setMcuEditing] = useState<VinteoScheduleItem | null>(null);
  const [mcuForm, setMcuForm] = useState({
    conference: confs[0]?.number || confs[0]?.id || '1000',
    description: '',
    startTime: defaultStartLocal(15),
    endTime: defaultStartLocal(75),
    repeat: 'none',
    enabled: true,
  });
  const [showTempForm, setShowTempForm] = useState(false);
  const [tempForm, setTempForm] = useState({
    name: '',
    startTime: defaultStartLocal(20),
    endTime: defaultStartLocal(80),
    pin: '',
  });

  // --- Console Auto Schedules State ---
  const { data: schedules = [], isFetching, refetch } = useSchedulesQuery(true);
  const openRoom = useOpsStore((s) => s.openRoom);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [runningId, setRunningId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ScheduleItem | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { menuState, openMenu, closeMenu } = useContextMenu();

  const loadMcuSchedules = useCallback(async () => {
    if (!mcuId) return;
    setMcuLoading(true);
    setError(null);
    try {
      const items = await opsApi.mcuSchedules(mcuId);
      setMcuSchedules(Array.isArray(items) ? items : []);
    } catch (err) {
      setError(`Không tải được lịch họp MCU: ${getErrorMessage(err)}`);
    } finally {
      setMcuLoading(false);
    }
  }, [mcuId]);

  useEffect(() => {
    if (modeTab !== 'mcu' || !mcuId) return;
    const t = window.setTimeout(() => {
      void loadMcuSchedules();
    }, 0);
    return () => window.clearTimeout(t);
  }, [modeTab, mcuId, loadMcuSchedules]);

  const submitMcuSchedule = async (e: FormEvent) => {
    e.preventDefault();
    if (!mcuId || !mcuForm.conference.trim() || !mcuForm.startTime) return;
    setMcuSaving(true);
    setError(null);
    try {
      const payload: Partial<VinteoScheduleItem> = {
        conference: mcuForm.conference.trim(),
        description: mcuForm.description.trim() || `Lịch họp phòng ${mcuForm.conference.trim()}`,
        startTime: new Date(mcuForm.startTime).toISOString(),
        endTime: mcuForm.endTime ? new Date(mcuForm.endTime).toISOString() : undefined,
        repeat: mcuForm.repeat,
        enabled: mcuForm.enabled,
      };
      if (mcuEditing) {
        await opsApi.updateMcuSchedule(mcuId, mcuEditing.conference, mcuEditing.id, payload);
        say('Đã cập nhật lịch họp trên MCU Vinteo');
      } else {
        await opsApi.createMcuSchedule(mcuId, payload);
        say('Đã tạo lịch họp mới trên MCU Vinteo');
      }
      setMcuEditing(null);
      setMcuForm((f) => ({ ...f, description: '', startTime: defaultStartLocal(15), endTime: defaultStartLocal(75) }));
      await loadMcuSchedules();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setMcuSaving(false);
    }
  };

  const submitTempConf = async (e: FormEvent) => {
    e.preventDefault();
    if (!mcuId || !tempForm.name.trim() || !tempForm.startTime) return;
    setMcuSaving(true);
    setError(null);
    try {
      await opsApi.scheduleTempConference(mcuId, {
        name: tempForm.name.trim(),
        description: tempForm.name.trim(),
        startTime: new Date(tempForm.startTime).toISOString(),
        endTime: tempForm.endTime ? new Date(tempForm.endTime).toISOString() : undefined,
        pin: tempForm.pin.trim() || undefined,
      });
      say(`Đã đặt lịch phòng tạm "${tempForm.name.trim()}" trên MCU Vinteo`);
      setTempForm({ name: '', startTime: defaultStartLocal(20), endTime: defaultStartLocal(80), pin: '' });
      setShowTempForm(false);
      await loadMcuSchedules();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setMcuSaving(false);
    }
  };

  const deleteMcuScheduleItem = async (item: VinteoScheduleItem) => {
    if (!mcuId) return;
    setError(null);
    try {
      await opsApi.deleteMcuSchedules(mcuId, [item.id], item.conference);
      say(`Đã xóa lịch MCU "${item.description || item.title || item.id}"`);
      await loadMcuSchedules();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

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
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
        <div className="ops-workbench-tabs">
          <button
            type="button"
            className={`ops-workbench-tab${modeTab === 'mcu' ? ' ops-workbench-tab--active' : ''}`}
            onClick={() => setModeTab('mcu')}
          >
            <Server size={12} /> Lịch họp MCU Vinteo ({mcuSchedules.length})
          </button>
          <button
            type="button"
            className={`ops-workbench-tab${modeTab === 'console' ? ' ops-workbench-tab--active' : ''}`}
            onClick={() => setModeTab('console')}
          >
            <CalendarDays size={12} /> Lịch tự động Console ({schedules.length})
          </button>
        </div>

        {modeTab === 'mcu' && (
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              className={`ops-btn ops-btn--sm ${showTempForm ? 'ops-btn--amber' : ''}`}
              onClick={() => setShowTempForm((v) => !v)}
            >
              <Sparkles size={12} /> Đặt lịch phòng tạm
            </button>
            <button type="button" className="ops-btn ops-btn--sm" disabled={mcuLoading} onClick={() => void loadMcuSchedules()}>
              <RefreshCw size={12} className={mcuLoading ? 'ops-spin' : ''} /> Làm mới
            </button>
          </div>
        )}
      </div>

      {error && <div className="ops-error-box">{error}</div>}

      {/* TAB 1: MCU VINTEO NATIVE SCHEDULES */}
      {modeTab === 'mcu' && (
        <>
          {showTempForm && (
            <form
              className="ops-subpanel"
              style={{ padding: 10, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end', borderColor: 'var(--status-warning)' }}
              onSubmit={(e) => void submitTempConf(e)}
            >
              <div style={{ width: '100%', fontSize: 11.5, fontWeight: 700, color: 'var(--status-warning)' }}>
                Đặt lịch phòng họp tạm thời (Vinteo POST /api/v1/schedule_temporary_conference)
              </div>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 11, flex: 1, minWidth: 160 }}>
                Tên phòng tạm
                <input
                  className="ops-input ops-input--sm"
                  value={tempForm.name}
                  onChange={(e) => setTempForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder="VD: Họp đột xuất Ban chỉ đạo"
                  required
                />
              </label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 11 }}>
                Bắt đầu
                <input
                  type="datetime-local"
                  className="ops-input ops-input--sm"
                  value={tempForm.startTime}
                  onChange={(e) => setTempForm((f) => ({ ...f, startTime: e.target.value }))}
                  required
                />
              </label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 11 }}>
                Kết thúc
                <input
                  type="datetime-local"
                  className="ops-input ops-input--sm"
                  value={tempForm.endTime}
                  onChange={(e) => setTempForm((f) => ({ ...f, endTime: e.target.value }))}
                />
              </label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 11, width: 90 }}>
                PIN (tùy chọn)
                <input
                  className="ops-input ops-input--sm"
                  value={tempForm.pin}
                  onChange={(e) => setTempForm((f) => ({ ...f, pin: e.target.value }))}
                  placeholder="1234"
                />
              </label>
              <button type="submit" className="ops-btn ops-btn--sm ops-btn--primary" disabled={mcuSaving}>
                <Plus size={12} /> Tạo phòng tạm
              </button>
            </form>
          )}

          <form
            className="ops-subpanel"
            style={{ padding: 10, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end' }}
            onSubmit={(e) => void submitMcuSchedule(e)}
          >
            <label style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 11, width: 150 }}>
              Phòng họp MCU
              <select
                className="ops-select ops-select--sm"
                value={mcuForm.conference}
                onChange={(e) => setMcuForm((f) => ({ ...f, conference: e.target.value }))}
                disabled={!!mcuEditing}
              >
                {confs.map((c) => (
                  <option key={c.id} value={c.number || c.id}>
                    {c.name || c.id} (#{c.number || c.id})
                  </option>
                ))}
                {confs.length === 0 && <option value="1000">1000</option>}
              </select>
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 11, flex: 1, minWidth: 160 }}>
              Mô tả / Tiêu đề
              <input
                className="ops-input ops-input--sm"
                value={mcuForm.description}
                onChange={(e) => setMcuForm((f) => ({ ...f, description: e.target.value }))}
                placeholder="VD: Giao ban đầu tuần"
              />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 11 }}>
              Bắt đầu
              <input
                type="datetime-local"
                className="ops-input ops-input--sm"
                value={mcuForm.startTime}
                onChange={(e) => setMcuForm((f) => ({ ...f, startTime: e.target.value }))}
                required
              />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 11 }}>
              Kết thúc
              <input
                type="datetime-local"
                className="ops-input ops-input--sm"
                value={mcuForm.endTime}
                onChange={(e) => setMcuForm((f) => ({ ...f, endTime: e.target.value }))}
              />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 11, width: 105 }}>
              Lặp lại
              <select
                className="ops-select ops-select--sm"
                value={mcuForm.repeat}
                onChange={(e) => setMcuForm((f) => ({ ...f, repeat: e.target.value }))}
              >
                <option value="none">Một lần</option>
                <option value="daily">Hàng ngày</option>
                <option value="weekly">Hàng tuần</option>
                <option value="monthly">Hàng tháng</option>
              </select>
            </label>
            <button type="submit" className="ops-btn ops-btn--sm ops-btn--primary" disabled={mcuSaving}>
              {mcuEditing ? <Save size={12} /> : <Plus size={12} />} {mcuEditing ? 'Lưu lịch' : 'Thêm lịch MCU'}
            </button>
            {mcuEditing && (
              <button
                type="button"
                className="ops-btn ops-btn--sm ops-btn--ghost"
                onClick={() => {
                  setMcuEditing(null);
                  setMcuForm((f) => ({ ...f, description: '' }));
                }}
              >
                <X size={12} /> Hủy
              </button>
            )}
          </form>

          <div className="rmx-table-wrap" style={{ flex: 1, minHeight: 200, overflow: 'auto' }}>
            <table className="rmx-table rmx-grid">
              <thead>
                <tr>
                  <th>Tiêu đề / Mô tả</th>
                  <th>Phòng MCU</th>
                  <th>Thời gian</th>
                  <th>Lặp lại</th>
                  <th>Trạng thái</th>
                  <th style={{ width: 90, textAlign: 'right' }}>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {mcuSchedules.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ padding: 24, textAlign: 'center', color: 'var(--text-muted)' }}>
                      {mcuLoading ? 'Đang tải lịch họp từ MCU...' : 'Chưa có lịch họp nào trên MCU Vinteo.'}
                    </td>
                  </tr>
                ) : (
                  mcuSchedules.map((item) => (
                    <tr key={`${item.conference}_${item.id}`}>
                      <td style={{ fontWeight: 700 }}>
                        {item.description || item.title || `Lịch #${item.id}`}
                        {item.temporary && (
                          <span className="ops-badge ops-badge--amber" style={{ marginLeft: 6 }}>
                            Phòng tạm
                          </span>
                        )}
                      </td>
                      <td className="ops-mono">#{item.conference}</td>
                      <td className="ops-mono" style={{ fontSize: 11 }}>
                        <div>{fmtDateTime(item.startTime)}</div>
                        {item.endTime && <div style={{ color: 'var(--text-muted)' }}>→ {fmtDateTime(item.endTime)}</div>}
                      </td>
                      <td>{item.repeat || 'none'}</td>
                      <td>
                        <span className={`ops-badge ${item.enabled !== false ? 'ops-badge--emerald' : ''}`}>
                          {item.enabled !== false ? 'Kích hoạt' : 'Tạm dừng'}
                        </span>
                      </td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <div style={{ display: 'inline-flex', gap: 4 }}>
                          <button
                            type="button"
                            className="ops-btn ops-btn--xs"
                            title="Sửa lịch MCU"
                            onClick={() => {
                              setMcuEditing(item);
                              const toLocal = (iso?: string) => {
                                if (!iso) return defaultStartLocal(15);
                                const d = new Date(iso);
                                if (Number.isNaN(d.getTime())) return defaultStartLocal(15);
                                const pad = (n: number) => String(n).padStart(2, '0');
                                return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
                              };
                              setMcuForm({
                                conference: String(item.conference),
                                description: item.description || item.title || '',
                                startTime: toLocal(item.startTime),
                                endTime: item.endTime ? toLocal(item.endTime) : '',
                                repeat: item.repeat || 'none',
                                enabled: item.enabled !== false,
                              });
                            }}
                          >
                            <Pencil size={11} />
                          </button>
                          <button
                            type="button"
                            className="ops-btn ops-btn--xs ops-btn--red-soft"
                            title="Xóa lịch MCU"
                            onClick={() => void deleteMcuScheduleItem(item)}
                          >
                            <Trash2 size={11} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* TAB 2: CONSOLE AUTO SCHEDULES */}
      {modeTab === 'console' && (
        <>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontWeight: 700, fontSize: 13 }}>
                Danh sách lịch họp tự động Console (kiểm tra mỗi 15 giây)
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
        </>
      )}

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
