import { useCallback, useEffect, useState, type FC, type FormEvent } from 'react';
import { Lock, Plus, RefreshCw, Server, Shield, Trash2, Unlock } from 'lucide-react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { opsApi } from '@/services';
import type { AuthUser, VinteoUserItem } from '@/types/vinteo';
import { formatDateTimeVi, getErrorMessage } from '@/utils/formatters';

export interface UsersViewProps {
  mcuId?: string;
  currentUserId?: string;
  say: (msg: string, level?: 'info' | 'warn' | 'error') => void;
  refreshSignal?: number;
}

export const UsersView: FC<UsersViewProps> = ({ mcuId = '', currentUserId, say, refreshSignal = 0 }) => {
  const [tab, setTab] = useState<'console' | 'mcu'>('console');

  // --- Console Users ---
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({ username: '', displayName: '', role: 'operator', password: '' });
  const [deleteTarget, setDeleteTarget] = useState<AuthUser | null>(null);
  const [lockTarget, setLockTarget] = useState<AuthUser | null>(null);

  // --- MCU Native Users (Vinteo v2 /api/v2/users) ---
  const [mcuUsers, setMcuUsers] = useState<VinteoUserItem[]>([]);
  const [mcuLoading, setMcuLoading] = useState(false);
  const [mcuForm, setMcuForm] = useState({ username: '', name: '', email: '', role: 'operator', password: '' });

  const loadConsole = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setUsers(await opsApi.users());
    } catch (err) {
      setError(getErrorMessage(err, 'Không tải được danh sách người dùng Console'));
    } finally {
      setLoading(false);
    }
  }, []);

  const loadMcuUsers = useCallback(async () => {
    if (!mcuId) return;
    setMcuLoading(true);
    setError(null);
    try {
      const list = await opsApi.mcuUsers(mcuId);
      setMcuUsers(Array.isArray(list) ? list : []);
    } catch (err) {
      setError(getErrorMessage(err, 'Không tải được danh sách người dùng MCU Vinteo'));
    } finally {
      setMcuLoading(false);
    }
  }, [mcuId]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      if (tab === 'console') void loadConsole();
      else void loadMcuUsers();
    }, 0);
    return () => window.clearTimeout(t);
  }, [tab, loadConsole, loadMcuUsers, refreshSignal]);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      await opsApi.createUser(form);
      setForm({ username: '', displayName: '', role: 'operator', password: '' });
      say('Đã tạo tài khoản Console mới');
      await loadConsole();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateMcuUser = async (e: FormEvent) => {
    e.preventDefault();
    if (!mcuId || submitting || !mcuForm.username.trim()) return;
    setSubmitting(true);
    setError(null);
    try {
      await opsApi.createMcuUser(mcuId, {
        username: mcuForm.username.trim(),
        name: mcuForm.name.trim() || mcuForm.username.trim(),
        email: mcuForm.email.trim() || undefined,
        role: mcuForm.role,
        password: mcuForm.password || undefined,
      });
      setMcuForm({ username: '', name: '', email: '', role: 'operator', password: '' });
      say('Đã tạo người dùng mới trên MCU Vinteo');
      await loadMcuUsers();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, flex: 1, minHeight: 0 }}>
      <div className="ops-workbench-tabs">
        <button
          type="button"
          className={`ops-workbench-tab${tab === 'console' ? ' ops-workbench-tab--active' : ''}`}
          onClick={() => setTab('console')}
        >
          <Shield size={12} /> Người dùng Console ({users.length})
        </button>
        {mcuId && (
          <button
            type="button"
            className={`ops-workbench-tab${tab === 'mcu' ? ' ops-workbench-tab--active' : ''}`}
            onClick={() => setTab('mcu')}
          >
            <Server size={12} /> Người dùng MCU Vinteo ({mcuUsers.length})
          </button>
        )}
      </div>

      {error && <div className="ops-error-box">{error}</div>}

      {/* CONSOLE USERS TAB */}
      {tab === 'console' && (
        <>
          <div className="ops-subpanel" style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <strong style={{ fontSize: 13, color: 'var(--text-primary)' }}>Thêm tài khoản Console (RBAC)</strong>
              <button type="button" className="ops-btn ops-btn--sm" onClick={() => void loadConsole()} disabled={loading}>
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
                <option value="user">Người xem (Chỉ đọc)</option>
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
                              await loadConsole();
                            } catch (err) {
                              setError(getErrorMessage(err));
                            }
                          }}
                        >
                          <option value="admin">Quản trị hệ thống</option>
                          <option value="operator">Vận hành hội nghị</option>
                          <option value="auditor">Kiểm toán viên</option>
                          <option value="user">Người xem (Chỉ đọc)</option>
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
        </>
      )}

      {/* MCU VINTEO USERS TAB */}
      {tab === 'mcu' && mcuId && (
        <>
          <div className="ops-subpanel" style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <strong style={{ fontSize: 13, color: 'var(--text-primary)' }}>
                Thêm người dùng trực tiếp trên MCU Vinteo (/api/v2/users)
              </strong>
              <button type="button" className="ops-btn ops-btn--sm" onClick={() => void loadMcuUsers()} disabled={mcuLoading}>
                <RefreshCw size={12} className={mcuLoading ? 'ops-spin' : ''} /> Làm mới
              </button>
            </div>

            <form
              style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 8, alignItems: 'center' }}
              onSubmit={(e) => void handleCreateMcuUser(e)}
            >
              <input
                className="ops-input ops-input--sm"
                placeholder="Username MCU"
                value={mcuForm.username}
                onChange={(e) => setMcuForm((f) => ({ ...f, username: e.target.value }))}
                required
              />
              <input
                className="ops-input ops-input--sm"
                placeholder="Họ tên"
                value={mcuForm.name}
                onChange={(e) => setMcuForm((f) => ({ ...f, name: e.target.value }))}
              />
              <input
                className="ops-input ops-input--sm"
                placeholder="Email"
                value={mcuForm.email}
                onChange={(e) => setMcuForm((f) => ({ ...f, email: e.target.value }))}
              />
              <select
                className="ops-select ops-select--sm"
                value={mcuForm.role}
                onChange={(e) => setMcuForm((f) => ({ ...f, role: e.target.value }))}
              >
                <option value="admin">Admin MCU</option>
                <option value="operator">Operator MCU</option>
                <option value="moderator">Moderator MCU</option>
                <option value="viewer">Viewer MCU</option>
              </select>
              <input
                className="ops-input ops-input--sm"
                type="password"
                placeholder="Mật khẩu MCU"
                value={mcuForm.password}
                onChange={(e) => setMcuForm((f) => ({ ...f, password: e.target.value }))}
                required
              />
              <button type="submit" className="ops-btn ops-btn--sm ops-btn--primary" disabled={submitting}>
                <Plus size={12} /> Tạo user MCU
              </button>
            </form>
          </div>

          <div className="rmx-table-wrap" style={{ flex: 1, minHeight: 180, overflow: 'auto' }}>
            <table className="rmx-table rmx-grid">
              <thead>
                <tr>
                  <th>Username</th>
                  <th>Họ tên</th>
                  <th>Email</th>
                  <th>Vai trò MCU</th>
                  <th>Trạng thái</th>
                  <th style={{ width: 90, textAlign: 'right' }}>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {mcuUsers.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ padding: 20, textAlign: 'center', color: 'var(--text-muted)' }}>
                      {mcuLoading ? 'Đang tải...' : 'Không có người dùng MCU Vinteo nào.'}
                    </td>
                  </tr>
                ) : (
                  mcuUsers.map((u) => (
                    <tr key={u.id}>
                      <td className="ops-mono" style={{ fontWeight: 700 }}>{u.username}</td>
                      <td>{u.name || '—'}</td>
                      <td className="ops-mono" style={{ fontSize: 11 }}>{u.email || '—'}</td>
                      <td>
                        <span className="ops-badge ops-badge--sky">{u.role}</span>
                      </td>
                      <td>
                        <span className={`ops-badge ${u.enabled !== false ? 'ops-badge--emerald' : 'ops-badge--red'}`}>
                          {u.enabled !== false ? 'Hoạt động' : 'Đã khóa'}
                        </span>
                      </td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <div style={{ display: 'inline-flex', gap: 4 }}>
                          <button
                            type="button"
                            className="ops-btn ops-btn--xs"
                            title={u.enabled !== false ? 'Khóa user MCU' : 'Mở khóa user MCU'}
                            onClick={async () => {
                              try {
                                await opsApi.updateMcuUser(mcuId, u.id, { enabled: u.enabled === false });
                                await loadMcuUsers();
                              } catch (err) {
                                setError(getErrorMessage(err));
                              }
                            }}
                          >
                            {u.enabled !== false ? <Lock size={11} /> : <Unlock size={11} />}
                          </button>
                          <button
                            type="button"
                            className="ops-btn ops-btn--xs ops-btn--red-soft"
                            title="Xóa user MCU"
                            onClick={async () => {
                              try {
                                await opsApi.deleteMcuUser(mcuId, u.id);
                                say(`Đã xóa user MCU "${u.username}"`);
                                await loadMcuUsers();
                              } catch (err) {
                                setError(getErrorMessage(err));
                              }
                            }}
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
              await loadConsole();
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
              await loadConsole();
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
