import { useCallback, useEffect, useMemo, useState, type FC, type FormEvent } from 'react';
import { Calendar, CalendarClock, ChevronLeft, ChevronRight, List, Play, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { SmartLayoutPicker } from '@/components/SmartLayoutPicker';
import { ContextMenu, useContextMenu } from '@/components/context-menu';
import { buildScheduleMenuItems } from '@/components/context-menu/contextMenuActions';
import { opsApi } from '@/services';
import type { ConferenceSummary, ScheduleItem } from '@/types/vinteo';
import { getErrorMessage } from '@/utils/formatters';

type CalMode = 'list' | 'day' | 'week' | 'month';

export interface SchedulerViewProps {
  mcuId: string;
  confs: ConferenceSummary[];
  say: (msg: string, level?: 'info' | 'warn' | 'error') => void;
  refreshSignal?: number;
}

export const SchedulerView: FC<SchedulerViewProps> = ({ mcuId, confs, say, refreshSignal = 0 }) => {
  const [schedules, setSchedules] = useState<ScheduleItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [calMode, setCalMode] = useState<CalMode>('week');
  const [cursorDate, setCursorDate] = useState(() => new Date());
  const { menuState, openMenu, closeMenu } = useContextMenu();
  const [form, setForm] = useState({
    title: '',
    conf: '',
    startAt: '',
    endAt: '',
    mosaic: '105',
    banner: '',
    autoEnd: true,
  });

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setSchedules(await opsApi.schedules());
    } catch (err) {
      setError(getErrorMessage(err, 'Không tải được lịch họp'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) void load();
    });
    return () => {
      cancelled = true;
    };
  }, [load, refreshSignal]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!form.title.trim() || !form.conf || !form.startAt) return;
    setError(null);
    try {
      await opsApi.createSchedule({ ...form, title: form.title.trim(), mcu: mcuId });
      setForm({ title: '', conf: '', startAt: '', endAt: '', mosaic: '105', banner: '', autoEnd: true });
      say('Đã tạo lịch họp tự động');
      await load();
    } catch (err) {
      setError(getErrorMessage(err, 'Không tạo được lịch họp'));
    }
  };

  const calDays = useMemo(() => {
    const d = new Date(cursorDate);
    d.setHours(0, 0, 0, 0);
    if (calMode === 'day') return [d];
    if (calMode === 'week') {
      const day = (d.getDay() + 6) % 7;
      d.setDate(d.getDate() - day);
      return Array.from({ length: 7 }, (_, i) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + i));
    }
    const first = new Date(d.getFullYear(), d.getMonth(), 1);
    const offset = (first.getDay() + 6) % 7;
    first.setDate(first.getDate() - offset);
    return Array.from({ length: 35 }, (_, i) => new Date(first.getFullYear(), first.getMonth(), first.getDate() + i));
  }, [calMode, cursorDate]);

  const shiftCursor = (delta: number) => {
    setCursorDate((prev) => {
      if (calMode === 'day') return new Date(prev.getFullYear(), prev.getMonth(), prev.getDate() + delta);
      if (calMode === 'week') return new Date(prev.getFullYear(), prev.getMonth(), prev.getDate() + delta * 7);
      return new Date(prev.getFullYear(), prev.getMonth() + delta, 1);
    });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {error && <div className="ops-error-box">{error}</div>}

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
        <div className="ops-segmented">
          {(
            [
              { id: 'day', label: 'Ngày' },
              { id: 'week', label: 'Tuần' },
              { id: 'month', label: 'Tháng' },
              { id: 'list', label: 'Danh sách' },
            ] as const
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              className={`ops-segmented__btn${calMode === m.id ? ' ops-segmented__btn--active' : ''}`}
              onClick={() => setCalMode(m.id)}
            >
              {m.id === 'list' ? <List size={11} /> : <Calendar size={11} />} {m.label}
            </button>
          ))}
        </div>
        {calMode !== 'list' && (
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <button type="button" className="ops-btn ops-btn--xs" onClick={() => shiftCursor(-1)}><ChevronLeft size={12} /></button>
            <button type="button" className="ops-btn ops-btn--xs" onClick={() => setCursorDate(new Date())}>Hôm nay</button>
            <button type="button" className="ops-btn ops-btn--xs" onClick={() => shiftCursor(1)}><ChevronRight size={12} /></button>
            <span className="ops-mono" style={{ fontSize: 12, fontWeight: 700, marginLeft: 4 }}>
              Tháng {cursorDate.getMonth() + 1}/{cursorDate.getFullYear()}
            </span>
          </div>
        )}
      </div>

      {calMode !== 'list' && (
        <div
          className="ops-subpanel vinteo-calendar-root"
          style={{
            display: 'grid',
            gridTemplateColumns: calMode === 'day' ? '1fr' : 'repeat(7, minmax(0, 1fr))',
            gap: 1,
            backgroundColor: 'var(--cal-border, var(--border-default))',
          }}
        >
          {calDays.map((day) => {
            const isoDay = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
            const dayItems = schedules.filter((s) => String(s.startAt || '').startsWith(isoDay));
            return (
              <div
                key={isoDay}
                style={{
                  minHeight: calMode === 'month' ? 68 : 110,
                  padding: 6,
                  backgroundColor: 'var(--surface-panel)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 4,
                }}
              >
                <div className="ops-mono" style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--text-muted)' }}>
                  {day.getDate()}/{day.getMonth() + 1}
                </div>
                {dayItems.map((s) => (
                  <div
                    key={s.id}
                    className="ops-badge ops-badge--sky"
                    style={{ justifyContent: 'flex-start', cursor: 'pointer', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                    title={`${s.title} (${s.conf}) · ${s.startAt}`}
                    onContextMenu={(e) =>
                      openMenu(
                        e,
                        buildScheduleMenuItems(s, {
                          onRunNow: () => void opsApi.runScheduleNow(s.id).then(() => load()),
                          onEdit: () => setForm({ ...form, title: s.title, conf: s.conf, startAt: s.startAt, endAt: s.endAt || '', mosaic: s.mosaic || '105', banner: s.banner || '', autoEnd: s.autoEnd !== false }),
                          onDelete: () => void opsApi.deleteSchedule(s.id).then(() => load()),
                        })
                      )
                    }
                  >
                    {s.title}
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      )}

      <form
        className="ops-subpanel"
        style={{ padding: '16px 18px', display: 'flex', flexDirection: 'column', gap: 12 }}
        onSubmit={(e) => void handleSubmit(e)}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontWeight: 700, fontSize: 13.5 }}>
            <CalendarClock size={15} color="var(--text-accent)" />
            Đăng ký Lịch họp Tự động (Server Cron 15s)
          </span>
          <button type="button" className="ops-btn ops-btn--sm" onClick={() => void load()} disabled={loading}>
            <RefreshCw size={12} className={loading ? 'ops-spin' : ''} /> Làm mới
          </button>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: 10 }}>
          <input className="ops-input ops-input--sm" style={{ minWidth: 0, width: '100%' }} placeholder="Tên cuộc họp (VD: Giao ban đầu tuần)" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required />
          <select className="ops-select ops-select--sm" style={{ minWidth: 0, width: '100%' }} value={form.conf} onChange={(e) => setForm({ ...form, conf: e.target.value })} required>
            <option value="">-- Chọn phòng hội nghị --</option>
            {confs.map((c) => (
              <option key={c.id} value={c.id}>{c.number || c.id} · {c.name}</option>
            ))}
          </select>
          <input className="ops-input ops-input--sm" style={{ minWidth: 0, width: '100%' }} type="datetime-local" value={form.startAt} onChange={(e) => setForm({ ...form, startAt: e.target.value })} required />
          <input className="ops-input ops-input--sm" style={{ minWidth: 0, width: '100%' }} type="datetime-local" value={form.endAt} onChange={(e) => setForm({ ...form, endAt: e.target.value })} />
          <SmartLayoutPicker
            currentCode={form.mosaic}
            onSelect={(code) => setForm({ ...form, mosaic: code })}
            fullWidth
            size="md"
            prefix="Bố cục:"
          />
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 10 }}>
          <input className="ops-input ops-input--sm" placeholder="Banner tự hiển thị khi mở phòng (tùy chọn)..." value={form.banner} onChange={(e) => setForm({ ...form, banner: e.target.value })} />
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 18, flexWrap: 'wrap', fontSize: 12.5 }}>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
            <input type="checkbox" checked={form.autoEnd} onChange={(e) => setForm({ ...form, autoEnd: e.target.checked })} />
            Tự động kết thúc phòng khi hết giờ
          </label>
        </div>

        <div>
          <button type="submit" className="ops-btn ops-btn--sm ops-btn--success">
            <Plus size={13} /> Tạo lịch họp tự động
          </button>
        </div>
      </form>

      <div className="rmx-table-wrap">
        <table className="rmx-table">
          <thead>
            <tr>
              <th>Cuộc họp</th>
              <th>Phòng họp</th>
              <th>Bắt đầu → Kết thúc</th>
              <th>Tự động</th>
              <th>Trạng thái</th>
              <th style={{ textAlign: 'right' }}>Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {schedules.length === 0 ? (
              <tr>
                <td colSpan={6} style={{ padding: '24px 14px', textAlign: 'center', color: 'var(--text-muted)' }}>
                  Chưa có lịch họp nào được đăng ký.
                </td>
              </tr>
            ) : (
              schedules.map((s) => (
                <tr
                  key={s.id}
                  onContextMenu={(e) =>
                    openMenu(
                      e,
                      buildScheduleMenuItems(s, {
                        onRunNow: () => void opsApi.runScheduleNow(s.id).then(() => load()),
                        onEdit: () => setForm({ ...form, title: s.title, conf: s.conf, startAt: s.startAt, endAt: s.endAt || '', mosaic: s.mosaic || '105', banner: s.banner || '', autoEnd: s.autoEnd !== false }),
                        onDelete: () => void opsApi.deleteSchedule(s.id).then(() => load()),
                      })
                    )
                  }
                >
                  <td style={{ fontWeight: 700 }}>{s.title}</td>
                  <td className="ops-mono">{s.conf}</td>
                  <td className="ops-mono">{s.startAt}{s.endAt ? ` → ${s.endAt}` : ''}</td>
                  <td>
                    <div style={{ display: 'inline-flex', gap: 4 }}>
                      {s.autoEnd !== false && <span className="ops-badge ops-badge--sky">Tự tắt</span>}
                    </div>
                  </td>
                  <td>
                    <span className={`ops-badge ops-badge--${s.status === 'running' ? 'emerald' : s.status === 'error' ? 'red' : 'sky'}`}>
                      {s.status || 'pending'}
                    </span>
                  </td>
                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                    <div style={{ display: 'inline-flex', gap: 6 }}>
                      <button
                        type="button"
                        className="ops-btn ops-btn--xs ops-btn--emerald-soft"
                        style={{ height: 28, padding: '0 8px' }}
                        onClick={async () => {
                          try {
                            await opsApi.runScheduleNow(s.id);
                            say(`Đã kích hoạt lịch "${s.title}"`);
                            await load();
                          } catch (err) {
                            setError(getErrorMessage(err));
                          }
                        }}
                      >
                        <Play size={11} /> Chạy ngay
                      </button>
                      <button
                        type="button"
                        className="ops-btn ops-btn--xs ops-btn--red-soft"
                        style={{ height: 28, padding: '0 8px' }}
                        onClick={async () => {
                          try {
                            await opsApi.deleteSchedule(s.id);
                            await load();
                          } catch (err) {
                            setError(getErrorMessage(err));
                          }
                        }}
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <ContextMenu open={menuState.open} x={menuState.x} y={menuState.y} items={menuState.items} onClose={closeMenu} />
    </div>
  );
};

export default SchedulerView;
