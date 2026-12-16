import { useState, type FC, type FormEvent } from 'react';
import { Plus, Trash2, Webhook } from 'lucide-react';
import { useDeleteWebhookMutation, useSaveWebhookMutation, useWebhooksQuery } from '@/queries';
import { getErrorMessage } from '@/utils/formatters';

export const WebhooksView: FC<{ mcuId: string; say: (m: string, lvl?: 'info' | 'warn' | 'error') => void }> = ({ mcuId, say }) => {
  const { data: list = [] } = useWebhooksQuery(mcuId, !!mcuId);
  const saveMut = useSaveWebhookMutation(mcuId);
  const delMut = useDeleteWebhookMutation(mcuId);
  const [form, setForm] = useState({ name: '', url: '', events: 'conference.started,conference.stopped,participant.joined' });

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || !form.url.trim()) return;
    try {
      await saveMut.mutateAsync({
        name: form.name.trim(),
        url: form.url.trim(),
        events: form.events.split(',').map((s) => s.trim()).filter(Boolean),
        enabled: true,
      });
      setForm({ name: '', url: '', events: 'conference.started,conference.stopped,participant.joined' });
      say('Đã thêm Webhook subscriber');
    } catch (err) {
      say(getErrorMessage(err, 'Không lưu được Webhook'), 'error');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await delMut.mutateAsync(id);
      say('Đã xóa Webhook');
    } catch (err) {
      say(getErrorMessage(err, 'Không xóa được Webhook'), 'error');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, flex: 1, minHeight: 0 }}>
      <form className="ops-subpanel" style={{ padding: 12, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end' }} onSubmit={(e) => void submit(e)}>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 11, width: 160 }}>
          <span>Tên Webhook</span>
          <input className="ops-input ops-input--sm" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} placeholder="VD: SIEM Alert" required />
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 11, flex: 1, minWidth: 200 }}>
          <span>Endpoint URL</span>
          <input className="ops-input ops-input--sm" value={form.url} onChange={(e) => setForm((f) => ({ ...f, url: e.target.value }))} placeholder="https://example.local/hook" required />
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 11, flex: 1, minWidth: 200 }}>
          <span>Sự kiện (cách nhau dấu phẩy)</span>
          <input className="ops-input ops-input--sm" value={form.events} onChange={(e) => setForm((f) => ({ ...f, events: e.target.value }))} />
        </label>
        <button type="submit" className="ops-btn ops-btn--sm ops-btn--primary" disabled={saveMut.isPending}>
          <Plus size={12} /> Thêm Webhook
        </button>
      </form>

      <div className="rmx-table-wrap" style={{ flex: 1, minHeight: 180, overflow: 'auto' }}>
        <table className="rmx-table rmx-grid">
          <thead>
            <tr>
              <th>Tên</th>
              <th>URL</th>
              <th>Sự kiện</th>
              <th>Trạng thái</th>
              <th style={{ width: 60, textAlign: 'right' }}>Xóa</th>
            </tr>
          </thead>
          <tbody>
            {list.length === 0 ? (
              <tr>
                <td colSpan={5} style={{ padding: 16, textAlign: 'center', color: 'var(--text-muted)' }}>
                  Chưa có webhook nào được cấu hình.
                </td>
              </tr>
            ) : (
              list.map((w) => (
                <tr key={w.id}>
                  <td style={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Webhook size={12} color="var(--text-accent)" /> {w.name}
                  </td>
                  <td className="ops-mono" style={{ fontSize: 11 }}>{w.url}</td>
                  <td className="ops-mono" style={{ fontSize: 10.5 }}>{w.events.join(', ')}</td>
                  <td>
                    <span className={`ops-badge ${w.enabled ? 'ops-badge--emerald' : 'ops-badge--red'}`}>
                      {w.enabled ? 'Bật' : 'Tắt'}
                    </span>
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    <button type="button" aria-label={`Xóa webhook ${w.name}`} className="ops-btn ops-btn--xs ops-btn--red-soft" onClick={() => void handleDelete(w.id)}>
                      <Trash2 size={11} />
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

export default WebhooksView;
