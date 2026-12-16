import { useState, type FC, type FormEvent } from 'react';
import { Network, Plus, Trash2 } from 'lucide-react';
import { useDeleteGatewayMutation, useGatewaysQuery, useSaveGatewayMutation } from '@/queries';

export const GatewaysView: FC<{ mcuId: string; say: (m: string, lvl?: 'info' | 'warn' | 'error') => void }> = ({ mcuId, say }) => {
  const { data: gateways = [] } = useGatewaysQuery(mcuId, !!mcuId);
  const saveMut = useSaveGatewayMutation(mcuId);
  const delMut = useDeleteGatewayMutation(mcuId);
  const [form, setForm] = useState({ name: '', protocol: 'SIP' as 'SIP' | 'H323' | 'WebRTC' | 'RTMP', address: '', port: 5060, maxCalls: 60 });

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || !form.address.trim()) return;
    await saveMut.mutateAsync({ ...form, name: form.name.trim(), address: form.address.trim(), status: 'active' });
    setForm({ name: '', protocol: 'SIP', address: '', port: 5060, maxCalls: 60 });
    say('Đã lưu Gateway');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, flex: 1, minHeight: 0 }}>
      <form className="ops-subpanel" style={{ padding: 12, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end' }} onSubmit={(e) => void submit(e)}>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 11, flex: 1, minWidth: 140 }}>
          <span>Tên Gateway</span>
          <input className="ops-input ops-input--sm" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} placeholder="VD: SIP Trunk HN" required />
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 11, width: 96 }}>
          <span>Giao thức</span>
          <select className="ops-select ops-select--sm" value={form.protocol} onChange={(e) => setForm((f) => ({ ...f, protocol: e.target.value as 'SIP' | 'H323' | 'WebRTC' | 'RTMP' }))}>
            <option value="SIP">SIP</option>
            <option value="H323">H.323</option>
            <option value="WebRTC">WebRTC</option>
            <option value="RTMP">RTMP</option>
          </select>
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 11, flex: 1, minWidth: 140 }}>
          <span>Địa chỉ IP / Host</span>
          <input className="ops-input ops-input--sm" value={form.address} onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))} placeholder="192.168.100.10" required />
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 11, width: 76 }}>
          <span>Port</span>
          <input type="number" className="ops-input ops-input--sm" value={form.port} onChange={(e) => setForm((f) => ({ ...f, port: Number(e.target.value) }))} />
        </label>
        <button type="submit" className="ops-btn ops-btn--sm ops-btn--primary" disabled={saveMut.isPending}>
          <Plus size={12} /> Thêm Gateway
        </button>
      </form>

      <div className="rmx-table-wrap" style={{ flex: 1, minHeight: 180, overflow: 'auto' }}>
        <table className="rmx-table rmx-grid">
          <thead>
            <tr>
              <th>Tên Gateway</th>
              <th>Giao thức</th>
              <th>Địa chỉ</th>
              <th>Port</th>
              <th>Trạng thái</th>
              <th>Cuộc gọi</th>
              <th style={{ width: 60, textAlign: 'right' }}>Xóa</th>
            </tr>
          </thead>
          <tbody>
            {gateways.map((g) => (
              <tr key={g.id}>
                <td style={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Network size={12} color="var(--text-accent)" /> {g.name}
                </td>
                <td><span className="ops-badge ops-badge--sky">{g.protocol}</span></td>
                <td className="ops-mono">{g.address}</td>
                <td className="ops-mono">{g.port}</td>
                <td>
                  <span className={`ops-badge ${g.status === 'active' ? 'ops-badge--emerald' : 'ops-badge--red'}`}>{g.status}</span>
                </td>
                <td className="ops-mono">{g.activeCalls}/{g.maxCalls}</td>
                <td style={{ textAlign: 'right' }}>
                  <button type="button" className="ops-btn ops-btn--xs ops-btn--red-soft" onClick={() => void delMut.mutateAsync(g.id)}>
                    <Trash2 size={11} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default GatewaysView;
