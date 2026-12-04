import { useCallback, useEffect, useState, type FC, type FormEvent } from 'react';
import { FileText, Plus, Trash2 } from 'lucide-react';
import { SmartLayoutPicker } from '@/components/SmartLayoutPicker';
import { opsApi } from '@/services';
import { MOSAICS, type ConferenceSummary, type TemplateItem } from '@/types/vinteo';
import { getErrorMessage } from '@/utils/formatters';

export interface TemplatesAdminViewProps {
  mcuId: string;
  confs: ConferenceSummary[];
  onRefreshData: () => void;
  refreshSignal?: number;
}

export const TemplatesAdminView: FC<TemplatesAdminViewProps> = ({ mcuId, confs, onRefreshData, refreshSignal = 0 }) => {
  const [templates, setTemplates] = useState<TemplateItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({ name: '', conf: '', mosaic: '105', banner: '', autoRecord: false });

  const load = useCallback(async () => {
    setError(null);
    try {
      setTemplates(await opsApi.templates());
    } catch (err) {
      setError(getErrorMessage(err, 'Không tải được mẫu cuộc họp'));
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
    if (!form.name.trim()) return;
    setError(null);
    try {
      await opsApi.createTemplate({ ...form, name: form.name.trim(), mcu: mcuId });
      setForm({ name: '', conf: '', mosaic: '105', banner: '', autoRecord: false });
      onRefreshData();
      await load();
    } catch (err) {
      setError(getErrorMessage(err));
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
        <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontWeight: 700, fontSize: 13.5 }}>
          <FileText size={15} color="var(--text-accent)" />
          Tạo Mẫu cuộc họp Dùng chung
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
          <input className="ops-input ops-input--sm" style={{ minWidth: 0, width: '100%' }} placeholder="Tên mẫu cuộc họp" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
          <select className="ops-select ops-select--sm" style={{ minWidth: 0, width: '100%' }} value={form.conf} onChange={(e) => setForm({ ...form, conf: e.target.value })}>
            <option value="">-- Phòng mặc định --</option>
            {confs.map((c) => (
              <option key={c.id} value={c.id}>{c.number || c.id} · {c.name}</option>
            ))}
          </select>
          <SmartLayoutPicker
            currentCode={form.mosaic}
            onSelect={(code) => setForm({ ...form, mosaic: code })}
            fullWidth
            size="md"
            prefix="Bố cục:"
          />
          <input className="ops-input ops-input--sm" style={{ minWidth: 0, width: '100%' }} placeholder="Banner (tuỳ chọn)" value={form.banner} onChange={(e) => setForm({ ...form, banner: e.target.value })} />
        </div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, cursor: 'pointer' }}>
            <input type="checkbox" checked={form.autoRecord} onChange={(e) => setForm({ ...form, autoRecord: e.target.checked })} /> Tự động bật Ghi hình (REC)
          </label>
          <button type="submit" className="ops-btn ops-btn--sm ops-btn--success">
            <Plus size={13} /> Lưu mẫu cuộc họp
          </button>
        </div>
      </form>

      <div className="rmx-table-wrap">
        <table className="rmx-table">
          <thead>
            <tr>
              <th>Tên mẫu</th>
              <th>Phòng mặc định</th>
              <th>Bố cục</th>
              <th>Banner</th>
              <th>Tự ghi REC</th>
              <th style={{ textAlign: 'right' }}>Xóa</th>
            </tr>
          </thead>
          <tbody>
            {templates.length === 0 ? (
              <tr>
                <td colSpan={6} style={{ padding: '24px 14px', textAlign: 'center', color: 'var(--text-muted)' }}>
                  Chưa có mẫu cuộc họp nào.
                </td>
              </tr>
            ) : (
              templates.map((t) => (
                <tr key={t.id}>
                  <td style={{ fontWeight: 700 }}>{t.name}</td>
                  <td className="ops-mono">{t.conf || '—'}</td>
                  <td><span className="ops-badge ops-badge--sky">{t.mosaic ? MOSAICS[t.mosaic]?.label || t.mosaic : '—'}</span></td>
                  <td style={{ color: 'var(--text-muted)' }}>{t.banner || '—'}</td>
                  <td>{t.autoRecord ? <span className="ops-badge ops-badge--red">Có</span> : 'Không'}</td>
                  <td style={{ textAlign: 'right' }}>
                    <button
                      type="button"
                      className="ops-btn ops-btn--xs ops-btn--red-soft"
                      style={{ height: 28, padding: '0 8px' }}
                      onClick={async () => {
                        try {
                          await opsApi.deleteTemplate(t.id);
                          onRefreshData();
                          await load();
                        } catch (err) {
                          setError(getErrorMessage(err));
                        }
                      }}
                    >
                      <Trash2 size={12} />
                    </button>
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

export default TemplatesAdminView;
