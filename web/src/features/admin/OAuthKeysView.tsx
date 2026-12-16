import { useState, type FC, type FormEvent } from 'react';
import { Copy, KeyRound, Plus, Trash2 } from 'lucide-react';
import { useDeleteOAuthKeyMutation, useOAuthKeysQuery, useSaveOAuthKeyMutation } from '@/queries';
import { getErrorMessage } from '@/utils/formatters';

export const OAuthKeysView: FC<{ say: (m: string, lvl?: 'info' | 'warn' | 'error') => void }> = ({ say }) => {
  const { data: keys = [] } = useOAuthKeysQuery();
  const saveMut = useSaveOAuthKeyMutation();
  const delMut = useDeleteOAuthKeyMutation();
  const [name, setName] = useState('');
  const [type, setType] = useState<'apikey' | 'oauth2'>('apikey');
  const [createdSecret, setCreatedSecret] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    try {
      const res = await saveMut.mutateAsync({ name: name.trim(), type });
      setName('');
      if (res.secretOnce) setCreatedSecret(res.secretOnce);
      say('Đã tạo khóa truy cập mới');
    } catch (err) {
      say(getErrorMessage(err, 'Không tạo được khóa truy cập'), 'error');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await delMut.mutateAsync(id);
      say('Đã thu hồi khóa truy cập');
    } catch (err) {
      say(getErrorMessage(err, 'Không thu hồi được khóa'), 'error');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, flex: 1, minHeight: 0 }}>
      <form className="ops-subpanel" style={{ padding: 12, display: 'flex', gap: 8, alignItems: 'flex-end', flexWrap: 'wrap' }} onSubmit={(e) => void submit(e)}>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 11, flex: 1, minWidth: 180 }}>
          <span>Tên ứng dụng / API Key</span>
          <input className="ops-input ops-input--sm" value={name} onChange={(e) => setName(e.target.value)} placeholder="VD: Portal Integration" required />
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 11, width: 130 }}>
          <span>Loại xác thực</span>
          <select className="ops-select ops-select--sm" value={type} onChange={(e) => setType(e.target.value as 'apikey' | 'oauth2')}>
            <option value="apikey">API Key</option>
            <option value="oauth2">OAuth 2.0 Client</option>
          </select>
        </label>
        <button type="submit" className="ops-btn ops-btn--sm ops-btn--primary" disabled={saveMut.isPending}>
          <Plus size={12} /> Tạo mới
        </button>
      </form>

      {createdSecret && (
        <div className="ops-subpanel" style={{ padding: 10, borderColor: 'var(--status-warning)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <div style={{ fontSize: 11.5 }}>
            <b>Secret / Token (chỉ hiển thị 1 lần — gửi qua header <code className="ops-mono">X-API-Key</code>):</b>{' '}
            <code className="ops-mono">{createdSecret}</code>
          </div>
          <button
            type="button"
            className="ops-btn ops-btn--xs"
            onClick={() => {
              void navigator.clipboard?.writeText(createdSecret);
              say('Đã sao chép Secret');
            }}
          >
            <Copy size={11} /> Sao chép
          </button>
        </div>
      )}

      <div className="rmx-table-wrap" style={{ flex: 1, minHeight: 180, overflow: 'auto' }}>
        <table className="rmx-table rmx-grid">
          <thead>
            <tr>
              <th>Tên</th>
              <th>Loại</th>
              <th>Client ID</th>
              <th>Scopes</th>
              <th>Ngày tạo</th>
              <th style={{ width: 60, textAlign: 'right' }}>Thu hồi</th>
            </tr>
          </thead>
          <tbody>
            {keys.length === 0 ? (
              <tr>
                <td colSpan={6} style={{ padding: 16, textAlign: 'center', color: 'var(--text-muted)' }}>
                  Chưa có OAuth 2.0 Client hoặc API Key nào.
                </td>
              </tr>
            ) : (
              keys.map((k) => (
                <tr key={k.id}>
                  <td style={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <KeyRound size={12} color="var(--text-accent)" /> {k.name}
                  </td>
                  <td><span className="ops-badge ops-badge--sky">{k.type.toUpperCase()}</span></td>
                  <td className="ops-mono" style={{ fontSize: 11 }}>{k.clientId}</td>
                  <td className="ops-mono" style={{ fontSize: 10.5 }}>{k.scopes.join(', ')}</td>
                  <td className="ops-mono" style={{ fontSize: 11 }}>{new Date(k.createdAt).toLocaleDateString('vi-VN')}</td>
                  <td style={{ textAlign: 'right' }}>
                    <button type="button" aria-label={`Thu hồi khóa ${k.name}`} className="ops-btn ops-btn--xs ops-btn--red-soft" onClick={() => void handleDelete(k.id)}>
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

export default OAuthKeysView;
