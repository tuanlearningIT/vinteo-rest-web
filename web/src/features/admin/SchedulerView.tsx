import { useCallback, useEffect, useState, type FC, type FormEvent } from 'react';
import { CalendarClock, Play, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { SmartLayoutPicker } from '@/components/SmartLayoutPicker';
import { opsApi } from '@/services';
import type { ConferenceSummary, ScheduleItem } from '@/types/vinteo';
import { getErrorMessage } from '@/utils/formatters';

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
  const [form, setForm] = useState({
    title: '',
    conf: '',
    startAt: '',
    endAt: '',
    mosaic: '105',
    banner: '',
    autoRecord: false,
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
      setForm({ title: '', conf: '', startAt: '', endAt: '', mosaic: '105', banner: '', autoRecord: false, autoEnd: true });
      say('Đã tạo lịch họp tự động');
      await load();
    } catch (err) {
      setError(getErrorMessage(err, 'Không tạo được lịch họp'));
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {error && <div className="ops-error-box">{error}</div>}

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
            <input type="checkbox" checked={form.autoRecord} onChange={(e) => setForm({ ...form, autoRecord: e.target.checked })} />
            Tự động bật Ghi hình (REC)
          </label>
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
                <tr key={s.id}>
                  <td style={{ fontWeight: 700 }}>{s.title}</td>
                  <td className="ops-mono">{s.conf}</td>
                  <td className="ops-mono">{s.startAt}{s.endAt ? ` → ${s.endAt}` : ''}</td>
                  <td>
                    <div style={{ display: 'inline-flex', gap: 4 }}>
                      {s.autoRecord && <span className="ops-badge ops-badge--red">REC</span>}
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
    </div>
  );
};

export default SchedulerView;
