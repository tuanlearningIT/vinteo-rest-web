import { useState, type FC, type FormEvent } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { opsApi } from '@/services';
import type { ConferenceSummary } from '@/types/vinteo';
import { getErrorMessage } from '@/utils/formatters';

export interface ConferencesAdminViewProps {
  mcuId: string;
  confs: ConferenceSummary[];
  onRefreshData: () => void;
  say: (msg: string, level?: 'info' | 'warn' | 'error') => void;
}

export const ConferencesAdminView: FC<ConferencesAdminViewProps> = ({ mcuId, confs, onRefreshData, say }) => {
  const [form, setForm] = useState({ name: '', number: '', pin: '' });
  const [error, setError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ConferenceSummary | null>(null);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    setError(null);
    try {
      await opsApi.createConferenceFull(mcuId, {
        name: form.name.trim(),
        number: form.number.trim() || undefined,
        pin: form.pin.trim() || undefined,
      });
      setForm({ name: '', number: '', pin: '' });
      say('Đã tạo hội nghị mới trên MCU');
      onRefreshData();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {error && <div className="ops-error-box">{error}</div>}
      <form
        className="ops-subpanel"
        style={{ padding: 10, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}
        onSubmit={(e) => void handleCreate(e)}
      >
        <input className="ops-input ops-input--sm" placeholder="Tên hội nghị" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
        <input className="ops-input ops-input--sm" placeholder="Số phòng (tuỳ chọn)" value={form.number} onChange={(e) => setForm({ ...form, number: e.target.value })} />
        <input className="ops-input ops-input--sm" placeholder="Mã PIN (tuỳ chọn)" value={form.pin} onChange={(e) => setForm({ ...form, pin: e.target.value })} />
        <button type="submit" className="ops-btn ops-btn--sm ops-btn--primary">
          <Plus size={12} /> Tạo hội nghị
        </button>
      </form>

      <div className="rmx-table-wrap">
        <table className="rmx-table">
          <thead>
            <tr>
              <th>Số</th>
              <th>Tên hội nghị</th>
              <th>Trạng thái</th>
              <th>Đang họp</th>
              <th style={{ textAlign: 'right' }}>Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {confs.map((c) => (
              <tr key={c.id}>
                <td className="ops-mono">{c.number || c.id}</td>
                <td style={{ fontWeight: 700 }}>{c.name}</td>
                <td>
                  <span className={`ops-badge ops-badge--${c.active ? 'emerald' : 'sky'}`}>
                    {c.active ? 'Đang bật' : 'Tắt'}
                  </span>
                </td>
                <td className="ops-tabular">{c.onlineCount ?? 0}</td>
                <td style={{ textAlign: 'right' }}>
                  <button
                    type="button"
                    className="ops-btn ops-btn--xs ops-btn--red-soft"
                    onClick={() => setDeleteTarget(c)}
                  >
                    <Trash2 size={11} /> Xóa
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {deleteTarget && (
        <ConfirmDialog
          title="Xóa phòng hội nghị"
          message={`Xóa hội nghị "${deleteTarget.name || deleteTarget.id}" khỏi MCU Vinteo?`}
          confirmLabel="Xóa hội nghị"
          danger
          onCancel={() => setDeleteTarget(null)}
          onConfirm={async () => {
            const target = deleteTarget;
            setDeleteTarget(null);
            try {
              await opsApi.deleteConference(mcuId, String(target.id));
              onRefreshData();
            } catch (err) {
              setError(getErrorMessage(err));
            }
          }}
        />
      )}
    </div>
  );
};

export default ConferencesAdminView;
