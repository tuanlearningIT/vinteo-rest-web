import { useCallback, useEffect, useState, type FC, type FormEvent } from 'react';
import { Lock, Plus, RefreshCw, Trash2, Unlock } from 'lucide-react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { opsApi } from '@/services';
import type { AuthUser } from '@/types/vinteo';
import { formatDateTimeVi, getErrorMessage } from '@/utils/formatters';

export interface UsersViewProps {
  currentUserId?: string;
  say: (msg: string, level?: 'info' | 'warn' | 'error') => void;
  refreshSignal?: number;
}

export const UsersView: FC<UsersViewProps> = ({ currentUserId, say, refreshSignal = 0 }) => {
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({ username: '', displayName: '', role: 'operator', password: '' });
  const [deleteTarget, setDeleteTarget] = useState<AuthUser | null>(null);
  const [lockTarget, setLockTarget] = useState<AuthUser | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setUsers(await opsApi.users());
    } catch (err) {
      setError(getErrorMessage(err, 'Không tải được danh sách người dùng'));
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

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      await opsApi.createUser(form);
      setForm({ username: '', displayName: '', role: 'operator', password: '' });
      say('Đã tạo tài khoản mới');
      await load();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14, flex: 1, minHeight: 0 }}>
      {error && <div className="ops-error-box">{error}</div>}

      <div className="ops-subpanel" style={{ padding: '16px 18px', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <strong style={{ fontSize: 13.5, color: 'var(--text-primary)' }}>Thêm tài khoản mới</strong>
          <button type="button" className="ops-btn ops-btn--sm" onClick={() => void load()} disabled={loading}>
            <RefreshCw size={12} className={loading ? 'ops-spin' : ''} /> Làm mới
          </button>
        </div>

        <form
          style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10, alignItems: 'center' }}
          onSubmit={(e) => void handleCreate(e)}
        >
          <input
            className="ops-input ops-input--sm"
            aria-label="Tên tài khoản"
            placeholder="Tài khoản (a-z, 0-9)"
            minLength={2}
            value={form.username}
            onChange={(e) => setForm({ ...form, username: e.target.value })}
            required
          />
          <input
            className="ops-input ops-input--sm"
            aria-label="Tên hiển thị"
            placeholder="Tên hiển thị"
            value={form.displayName}
            onChange={(e) => setForm({ ...form, displayName: e.target.value })}
          />
          <select
            className="ops-select ops-select--sm"
            aria-label="Vai trò người dùng"
            value={form.role}
            onChange={(e) => setForm({ ...form, role: e.target.value })}
          >
            <option value="admin">Quản trị hệ thống</option>
            <option value="operator">Vận hành hội nghị</option>
            <option value="auditor">Kiểm toán viên</option>
            <option value="user">Người xem bản ghi</option>
          </select>
          <input
            className="ops-input ops-input--sm"
            type="password"
            aria-label="Mật khẩu"
            placeholder="Mật khẩu (≥ 6 ký tự)"
            minLength={6}
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
            required
          />
          <button type="submit" className="ops-btn ops-btn--sm ops-btn--success" disabled={submitting}>
            <Plus size={13} /> {submitting ? 'Đang tạo...' : 'Tạo tài khoản'}
          </button>
        </form>
      </div>

      <div className="rmx-table-wrap" style={{ flex: 1, minHeight: 180, overflow: 'auto' }}>
        <table className="rmx-table rmx-grid">
          <thead>
            <tr>
              <th>Tài khoản</th>
              <th>Tên hiển thị</th>
              <th style={{ width: 200 }}>Vai trò</th>
              <th style={{ width: 120 }}>Trạng thái</th>
              <th style={{ width: 170 }}>Đăng nhập gần nhất</th>
              <th style={{ textAlign: 'right', width: 150 }}>Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {users.length === 0 ? (
              <tr>
                <td colSpan={6} style={{ padding: '20px 12px', textAlign: 'center', color: 'var(--text-muted)' }}>
                  {loading ? 'Đang tải...' : 'Chưa có tài khoản người dùng nào.'}
                </td>
              </tr>
            ) : (
              users.map((u) => (
              <tr key={u.id}>
                <td className="ops-mono" style={{ fontWeight: 700 }}>{u.username}</td>
                <td>{u.displayName}</td>
                <td>
                  <select
                    className="ops-select ops-select--sm"
                    style={{ width: '100%' }}
                    value={u.role}
                    disabled={u.id === currentUserId}
                    onChange={async (e) => {
                      setError(null);
                      try {
                        await opsApi.updateUser(u.id, { role: e.target.value });
                        await load();
                      } catch (err) {
                        setError(getErrorMessage(err));
                      }
                    }}
                  >
                    <option value="admin">Quản trị hệ thống</option>
                    <option value="operator">Vận hành hội nghị</option>
                    <option value="auditor">Kiểm toán viên</option>
                    <option value="user">Người xem bản ghi</option>
                  </select>
                </td>
                <td>
                  <span className={`ops-badge ops-badge--${u.disabled ? 'red' : 'emerald'}`}>
                    {u.disabled ? 'Đã khóa' : '• Hoạt động'}
                  </span>
                </td>
                <td className="ops-mono" style={{ color: 'var(--text-muted)' }}>
                  {u.lastLoginAt ? formatDateTimeVi(u.lastLoginAt) : '—'}
                </td>
                <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                  <div style={{ display: 'inline-flex', gap: 6 }}>
                    <button
                      type="button"
                      className="ops-btn ops-btn--xs"
                      style={{ height: 30, padding: '0 8px' }}
                      disabled={u.id === currentUserId}
                      title={u.disabled ? 'Mở khóa tài khoản' : 'Khóa tài khoản'}
                      aria-label={u.disabled ? `Mở khóa tài khoản ${u.username}` : `Khóa tài khoản ${u.username}`}
                      onClick={() => setLockTarget(u)}
                    >
                      {u.disabled ? <Unlock size={12} /> : <Lock size={12} />}
                    </button>
                    <button
                      type="button"
                      className="ops-btn ops-btn--xs ops-btn--red-soft"
                      style={{ height: 30, padding: '0 8px' }}
                      disabled={u.id === currentUserId}
                      title="Xóa tài khoản"
                      aria-label={`Xóa tài khoản ${u.username}`}
                      onClick={() => setDeleteTarget(u)}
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

      {lockTarget && (
        <ConfirmDialog
          title={lockTarget.disabled ? 'Mở khóa tài khoản' : 'Khóa tài khoản người dùng'}
          message={
            lockTarget.disabled
              ? `Mở khóa tài khoản "${lockTarget.username}" để cho phép đăng nhập trở lại?`
              : `Khóa tài khoản "${lockTarget.username}" và ngắt toàn bộ phiên đang hoạt động?`
          }
          confirmLabel={lockTarget.disabled ? 'Mở khóa' : 'Khóa tài khoản'}
          danger={!lockTarget.disabled}
          onCancel={() => setLockTarget(null)}
          onConfirm={async () => {
            const target = lockTarget;
            setLockTarget(null);
            setError(null);
            try {
              await opsApi.updateUser(target.id, { disabled: !target.disabled });
              await load();
            } catch (err) {
              setError(getErrorMessage(err));
            }
          }}
        />
      )}

      {deleteTarget && (
        <ConfirmDialog
          title="Xóa tài khoản người dùng"
          message={`Xóa vĩnh viễn tài khoản "${deleteTarget.username}"?`}
          confirmLabel="Xóa tài khoản"
          danger
          onCancel={() => setDeleteTarget(null)}
          onConfirm={async () => {
            const target = deleteTarget;
            setDeleteTarget(null);
            try {
              await opsApi.deleteUser(target.id);
              await load();
            } catch (err) {
              setError(getErrorMessage(err));
            }
          }}
        />
      )}
    </div>
  );
};

export default UsersView;
