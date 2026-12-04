import { useCallback, useEffect, useState, type FC, type FormEvent } from 'react';
import { Pencil, Plus, Trash2, X } from 'lucide-react';
import { opsApi } from '@/services';
import type { SharedAddressbook } from '@/types/vinteo';
import { getErrorMessage } from '@/utils/formatters';

export interface AddressBookAdminViewProps {
  onRefreshData: () => void;
  refreshSignal?: number;
}

export const AddressBookAdminView: FC<AddressBookAdminViewProps> = ({ onRefreshData, refreshSignal = 0 }) => {
  const [ab, setAb] = useState<SharedAddressbook>({ groups: [], entries: [] });
  const [error, setError] = useState<string | null>(null);
  const [groupName, setGroupName] = useState('');
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
  const [entry, setEntry] = useState({ name: '', address: '', protocol: 'SIP' as 'SIP' | 'H323', groupId: '' });
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setAb(await opsApi.addressbook());
    } catch (err) {
      setError(getErrorMessage(err, 'Không tải được danh bạ dùng chung'));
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

  const handleSaveGroup = async (e: FormEvent) => {
    e.preventDefault();
    if (!groupName.trim()) return;
    setError(null);
    try {
      await opsApi.saveAddressGroup(editingGroupId ? { id: editingGroupId, name: groupName.trim() } : { name: groupName.trim() });
      setGroupName('');
      setEditingGroupId(null);
      onRefreshData();
      await load();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  const handleSaveEntry = async (e: FormEvent) => {
    e.preventDefault();
    if (!entry.name.trim() || !entry.address.trim()) return;
    setError(null);
    try {
      await opsApi.saveAddressEntry(
        editingEntryId
          ? { id: editingEntryId, ...entry, groupId: entry.groupId || null }
          : { ...entry, groupId: entry.groupId || null }
      );
      setEntry({ name: '', address: '', protocol: 'SIP', groupId: '' });
      setEditingEntryId(null);
      onRefreshData();
      await load();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {error && <div className="ops-error-box">{error}</div>}
      <form
        className="ops-subpanel"
        style={{ padding: 10, display: 'flex', flexDirection: 'column', gap: 8 }}
        onSubmit={(e) => void handleSaveGroup(e)}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <input className="ops-input ops-input--sm" placeholder="Tên thư mục / đơn vị mới..." value={groupName} onChange={(e) => setGroupName(e.target.value)} />
          <button type="submit" className="ops-btn ops-btn--sm">
            <Plus size={12} /> {editingGroupId ? 'Lưu thư mục' : 'Tạo thư mục'}
          </button>
          {editingGroupId && (
            <button
              type="button"
              className="ops-btn ops-btn--sm ops-btn--ghost"
              onClick={() => {
                setEditingGroupId(null);
                setGroupName('');
              }}
            >
              <X size={12} /> Hủy
            </button>
          )}
        </div>
        {ab.groups.length > 0 && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            {ab.groups.map((g) => (
              <span
                key={g.id}
                className="ops-badge"
                style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '3px 8px', fontSize: 11.5 }}
              >
                <span>{g.name}</span>
                <button
                  type="button"
                  className="ops-btn ops-btn--xs ops-btn--ghost"
                  style={{ padding: '1px 4px', height: 18 }}
                  title={`Sửa thư mục "${g.name}"`}
                  onClick={() => {
                    setEditingGroupId(g.id);
                    setGroupName(g.name);
                  }}
                >
                  <Pencil size={10} />
                </button>
                <button
                  type="button"
                  className="ops-btn ops-btn--xs ops-btn--red-soft"
                  style={{ padding: '1px 4px', height: 18 }}
                  title={`Xóa thư mục "${g.name}"`}
                  onClick={async () => {
                    setError(null);
                    try {
                      await opsApi.deleteAddressGroup(g.id);
                      if (entry.groupId === g.id) setEntry((cur) => ({ ...cur, groupId: '' }));
                      onRefreshData();
                      await load();
                    } catch (err) {
                      setError(getErrorMessage(err));
                    }
                  }}
                >
                  <Trash2 size={10} />
                </button>
              </span>
            ))}
          </div>
        )}
      </form>

      <form
        className="ops-subpanel"
        style={{ padding: 10, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}
        onSubmit={(e) => void handleSaveEntry(e)}
      >
        <input className="ops-input ops-input--sm" placeholder="Tên điểm cầu" value={entry.name} onChange={(e) => setEntry({ ...entry, name: e.target.value })} required />
        <input className="ops-input ops-input--sm" placeholder="Địa chỉ IP / SIP URI" value={entry.address} onChange={(e) => setEntry({ ...entry, address: e.target.value })} required />
        <select className="ops-select ops-select--sm" value={entry.protocol} onChange={(e) => setEntry({ ...entry, protocol: e.target.value as 'SIP' | 'H323' })}>
          <option value="SIP">SIP</option>
          <option value="H323">H323</option>
        </select>
        <select className="ops-select ops-select--sm" value={entry.groupId} onChange={(e) => setEntry({ ...entry, groupId: e.target.value })}>
          <option value="">(Không thuộc thư mục)</option>
          {ab.groups.map((g) => (
            <option key={g.id} value={g.id}>{g.name}</option>
          ))}
        </select>
        <button type="submit" className="ops-btn ops-btn--sm ops-btn--primary">
          <Plus size={12} /> {editingEntryId ? 'Lưu điểm cầu' : 'Thêm điểm cầu'}
        </button>
        {editingEntryId && (
          <button
            type="button"
            className="ops-btn ops-btn--sm ops-btn--ghost"
            onClick={() => {
              setEditingEntryId(null);
              setEntry({ name: '', address: '', protocol: 'SIP', groupId: '' });
            }}
          >
            <X size={12} /> Hủy
          </button>
        )}
      </form>

      <div className="rmx-table-wrap">
        <table className="rmx-table">
          <thead>
            <tr>
              <th>Tên điểm cầu</th>
              <th>Địa chỉ</th>
              <th>Giao thức</th>
              <th>Thư mục</th>
              <th style={{ textAlign: 'right' }}>Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {ab.entries.length === 0 ? (
              <tr>
                <td colSpan={5} style={{ padding: '20px 12px', textAlign: 'center', color: 'var(--text-muted)' }}>
                  Chưa có mục danh bạ dùng chung nào.
                </td>
              </tr>
            ) : (
              ab.entries.map((item) => (
                <tr key={item.id}>
                  <td style={{ fontWeight: 600 }}>{item.name}</td>
                  <td className="ops-mono">{item.address}</td>
                  <td className="ops-mono">{item.protocol}</td>
                  <td>{ab.groups.find((g) => g.id === item.groupId)?.name || '—'}</td>
                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                    <button
                      type="button"
                      className="ops-btn ops-btn--xs"
                      style={{ marginRight: 4 }}
                      title={`Sửa "${item.name}"`}
                      onClick={() => {
                        setEditingEntryId(item.id);
                        setEntry({
                          name: item.name,
                          address: item.address,
                          protocol: (item.protocol === 'H323' ? 'H323' : 'SIP'),
                          groupId: item.groupId || '',
                        });
                      }}
                    >
                      <Pencil size={11} />
                    </button>
                    <button
                      type="button"
                      className="ops-btn ops-btn--xs ops-btn--red-soft"
                      onClick={async () => {
                        try {
                          await opsApi.deleteAddressEntry(item.id);
                          onRefreshData();
                          await load();
                        } catch (err) {
                          setError(getErrorMessage(err));
                        }
                      }}
                    >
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

export default AddressBookAdminView;
