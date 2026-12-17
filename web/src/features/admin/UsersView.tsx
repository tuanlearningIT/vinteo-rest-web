import { useCallback, useDeferredValue, useEffect, useMemo, useState, type FC, type FormEvent } from 'react';
import { Lock, Plus, RefreshCw, Search, Server, Shield, Trash2, Unlock } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { VirtualSpacerRow } from '@/components/VirtualSpacerRow';
import { useListVirtualizer } from '@/hooks';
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
  const { t } = useTranslation();
  const [tab, setTab] = useState<'console' | 'mcu'>('console');

  // --- Console Users ---
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [consoleSearch, setConsoleSearch] = useState('');
  const deferredConsoleSearch = useDeferredValue(consoleSearch);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({ username: '', displayName: '', role: 'operator', password: '' });
  const [deleteTarget, setDeleteTarget] = useState<AuthUser | null>(null);
  const [lockTarget, setLockTarget] = useState<AuthUser | null>(null);

  // --- MCU Native Users (Vinteo v2 /api/v2/users) ---
  const [mcuUsers, setMcuUsers] = useState<VinteoUserItem[]>([]);
  const [mcuSearch, setMcuSearch] = useState('');
  const deferredMcuSearch = useDeferredValue(mcuSearch);
  const [mcuLoading, setMcuLoading] = useState(false);
  const [mcuForm, setMcuForm] = useState({ username: '', name: '', email: '', role: 'operator', password: '' });
  const [mcuLockTarget, setMcuLockTarget] = useState<VinteoUserItem | null>(null);
  const [mcuDeleteTarget, setMcuDeleteTarget] = useState<VinteoUserItem | null>(null);

  const loadConsole = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setUsers(await opsApi.users());
    } catch (err) {
      setError(getErrorMessage(err, t('admin.users.loadConsoleErr')));
    } finally {
      setLoading(false);
    }
  }, [t]);

  const loadMcuUsers = useCallback(async () => {
    if (!mcuId) return;
    setMcuLoading(true);
    setError(null);
    try {
      const list = await opsApi.mcuUsers(mcuId);
      setMcuUsers(Array.isArray(list) ? list : []);
    } catch (err) {
      setError(getErrorMessage(err, t('admin.users.loadMcuErr')));
    } finally {
      setMcuLoading(false);
    }
  }, [mcuId, t]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (tab === 'console') void loadConsole();
      else void loadMcuUsers();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [tab, loadConsole, loadMcuUsers, refreshSignal]);

  const filteredUsers = useMemo(() => {
    const q = deferredConsoleSearch.trim().toLowerCase();
    if (!q) return users;
    return users.filter((u) => `${u.username} ${u.displayName || ''} ${u.role}`.toLowerCase().includes(q));
  }, [users, deferredConsoleSearch]);

  const filteredMcuUsers = useMemo(() => {
    const q = deferredMcuSearch.trim().toLowerCase();
    if (!q) return mcuUsers;
    return mcuUsers.filter((u) => `${u.username} ${u.name || ''} ${u.email || ''} ${u.role}`.toLowerCase().includes(q));
  }, [mcuUsers, deferredMcuSearch]);

  const {
    containerRef: consoleTableRef,
    isVirtualized: consoleIsVirtualized,
    handleScroll: consoleHandleScroll,
    visibleItems: consoleVisibleItems,
    topSpacerHeight: consoleTopSpacerHeight,
    bottomSpacerHeight: consoleBottomSpacerHeight,
    rowHeight: consoleRowHeight,
  } = useListVirtualizer(filteredUsers, {
    rowHeight: 46,
    threshold: 30,
    resetKey: `console:${deferredConsoleSearch}`,
  });

  const {
    containerRef: mcuTableRef,
    isVirtualized: mcuIsVirtualized,
    handleScroll: mcuHandleScroll,
    visibleItems: mcuVisibleItems,
    topSpacerHeight: mcuTopSpacerHeight,
    bottomSpacerHeight: mcuBottomSpacerHeight,
    rowHeight: mcuRowHeight,
  } = useListVirtualizer(filteredMcuUsers, {
    rowHeight: 44,
    threshold: 30,
    resetKey: `mcu:${mcuId}:${deferredMcuSearch}`,
  });

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      await opsApi.createUser(form);
      setForm({ username: '', displayName: '', role: 'operator', password: '' });
      say(t('admin.users.createdConsole'));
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
        password: mcuForm.password,
      });
      setMcuForm({ username: '', name: '', email: '', role: 'operator', password: '' });
      say(t('admin.users.createdMcu'));
      await loadMcuUsers();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, flex: 1, minHeight: 0, overflow: 'hidden' }}>
      <div className="ops-workbench-tabs" style={{ flexShrink: 0 }}>
        <button
          type="button"
          className={`ops-workbench-tab${tab === 'console' ? ' ops-workbench-tab--active' : ''}`}
          onClick={() => setTab('console')}
        >
          <Shield size={12} /> {t('admin.users.tabConsole', { count: users.length })}
        </button>
        {mcuId && (
          <button
            type="button"
            className={`ops-workbench-tab${tab === 'mcu' ? ' ops-workbench-tab--active' : ''}`}
            onClick={() => setTab('mcu')}
          >
            <Server size={12} /> {t('admin.users.tabMcu', { count: mcuUsers.length })}
          </button>
        )}
      </div>

      {error && <div className="ops-error-box" style={{ flexShrink: 0 }}>{error}</div>}

      {/* CONSOLE USERS TAB */}
      {tab === 'console' && (
        <>
          <div className="ops-subpanel" style={{ padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 10, flexShrink: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
              <strong style={{ fontSize: 13, color: 'var(--text-primary)' }}>{t('admin.users.addConsoleSectionTitle')}</strong>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <div className="ops-search-box" style={{ width: 220 }}>
                  <Search size={12} color="var(--text-dim)" />
                  <input
                    className="ops-bare-input"
                    placeholder={t('admin.users.searchConsolePlaceholder')}
                    value={consoleSearch}
                    onChange={(e) => setConsoleSearch(e.target.value)}
                  />
                </div>
                <button type="button" className="ops-btn ops-btn--sm" onClick={() => void loadConsole()} disabled={loading}>
                  <RefreshCw size={12} className={loading ? 'ops-spin' : ''} /> {t('common.refresh')}
                </button>
              </div>
            </div>

            <form
              style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10, alignItems: 'center' }}
              onSubmit={(e) => void handleCreate(e)}
            >
              <input
                className="ops-input ops-input--sm"
                aria-label={t('admin.users.usernameAria')}
                placeholder={t('admin.users.usernamePlaceholder')}
                minLength={2}
                value={form.username}
                onChange={(e) => setForm({ ...form, username: e.target.value })}
                required
              />
              <input
                className="ops-input ops-input--sm"
                aria-label={t('admin.users.displayNameAria')}
                placeholder={t('admin.users.displayNamePlaceholder')}
                value={form.displayName}
                onChange={(e) => setForm({ ...form, displayName: e.target.value })}
              />
              <select
                className="ops-select ops-select--sm"
                aria-label={t('admin.users.roleAria')}
                value={form.role}
                onChange={(e) => setForm({ ...form, role: e.target.value })}
              >
                <option value="admin">{t('admin.users.roleAdmin')}</option>
                <option value="operator">{t('admin.users.roleOperator')}</option>
                <option value="auditor">{t('admin.users.roleAuditor')}</option>
                <option value="user">{t('admin.users.roleViewer')}</option>
              </select>
              <input
                className="ops-input ops-input--sm"
                type="password"
                aria-label={t('admin.users.passwordAria')}
                placeholder={t('admin.users.passwordPlaceholder')}
                minLength={6}
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                required
              />
              <button type="submit" className="ops-btn ops-btn--sm ops-btn--success" disabled={submitting}>
                <Plus size={13} /> {submitting ? t('admin.users.creatingBtn') : t('admin.users.createConsoleUserBtn')}
              </button>
            </form>
          </div>

          <div
            ref={consoleTableRef}
            className="rmx-table-wrap"
            style={{ flex: 1, minHeight: 180, overflow: 'auto' }}
            onScroll={consoleIsVirtualized ? consoleHandleScroll : undefined}
          >
            <table className="rmx-table rmx-grid rmx-table--vrow-44">
              <thead>
                <tr>
                  <th>{t('admin.users.colUsername')}</th>
                  <th>{t('admin.users.colDisplayName')}</th>
                  <th style={{ width: 200 }}>{t('admin.users.colRole')}</th>
                  <th style={{ width: 120 }}>{t('admin.users.colStatus')}</th>
                  <th style={{ width: 170 }}>{t('admin.users.colLastLogin')}</th>
                  <th style={{ textAlign: 'right', width: 130 }}>{t('admin.users.colActions')}</th>
                </tr>
              </thead>
              <tbody>
                {filteredUsers.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ padding: '20px 12px', textAlign: 'center', color: 'var(--text-muted)' }}>
                      {loading
                        ? t('common.loading')
                        : users.length === 0
                          ? t('admin.users.emptyConsole')
                          : t('admin.users.emptyConsoleFiltered')}
                    </td>
                  </tr>
                ) : (
                  <>
                    <VirtualSpacerRow height={consoleTopSpacerHeight} colSpan={6} rowHeight={consoleRowHeight} />
                    {consoleVisibleItems.map((u) => (
                      <tr key={u.id}>
                        <td className="ops-mono" style={{ fontWeight: 700 }}>{u.username}</td>
                        <td>{u.displayName}</td>
                        <td>
                          <select
                            className="ops-select ops-select--sm"
                            style={{ width: '100%', height: 28 }}
                            aria-label={t('admin.users.userRoleAria', { username: u.username })}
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
                            <option value="admin">{t('admin.users.roleAdmin')}</option>
                            <option value="operator">{t('admin.users.roleOperator')}</option>
                            <option value="auditor">{t('admin.users.roleAuditor')}</option>
                            <option value="user">{t('admin.users.roleViewer')}</option>
                          </select>
                        </td>
                        <td>
                          <span className={`ops-badge ops-badge--${u.disabled ? 'red' : 'emerald'}`}>
                            {u.disabled ? t('admin.users.statusLocked') : `• ${t('admin.users.statusActive')}`}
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
                              disabled={u.id === currentUserId}
                              title={u.disabled ? t('admin.users.unlockUserTitle') : t('admin.users.lockUserTitle')}
                              aria-label={u.disabled ? t('admin.users.unlockUserAria', { username: u.username }) : t('admin.users.lockUserAria', { username: u.username })}
                              onClick={() => setLockTarget(u)}
                            >
                              {u.disabled ? <Unlock size={12} /> : <Lock size={12} />}
                            </button>
                            <button
                              type="button"
                              className="ops-btn ops-btn--xs ops-btn--red-soft"
                              disabled={u.id === currentUserId}
                              title={t('admin.users.deleteUserTitle')}
                              aria-label={t('admin.users.deleteUserAria', { username: u.username })}
                              onClick={() => setDeleteTarget(u)}
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                    <VirtualSpacerRow height={consoleBottomSpacerHeight} colSpan={6} rowHeight={consoleRowHeight} />
                  </>
                )}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* MCU VINTEO USERS TAB */}
      {tab === 'mcu' && mcuId && (
        <>
          <div className="ops-subpanel" style={{ padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 10, flexShrink: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
              <strong style={{ fontSize: 13, color: 'var(--text-primary)' }}>
                {t('admin.users.addMcuSectionTitle')}
              </strong>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <div className="ops-search-box" style={{ width: 220 }}>
                  <Search size={12} color="var(--text-dim)" />
                  <input
                    className="ops-bare-input"
                    placeholder={t('admin.users.searchMcuPlaceholder')}
                    value={mcuSearch}
                    onChange={(e) => setMcuSearch(e.target.value)}
                  />
                </div>
                <button type="button" className="ops-btn ops-btn--sm" onClick={() => void loadMcuUsers()} disabled={mcuLoading}>
                  <RefreshCw size={12} className={mcuLoading ? 'ops-spin' : ''} /> {t('common.refresh')}
                </button>
              </div>
            </div>

            <form
              style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 8, alignItems: 'center' }}
              onSubmit={(e) => void handleCreateMcuUser(e)}
            >
              <input
                className="ops-input ops-input--sm"
                placeholder={t('admin.users.mcuUsernamePlaceholder')}
                value={mcuForm.username}
                onChange={(e) => setMcuForm((f) => ({ ...f, username: e.target.value }))}
                required
              />
              <input
                className="ops-input ops-input--sm"
                placeholder={t('admin.users.mcuDisplayNamePlaceholder')}
                value={mcuForm.name}
                onChange={(e) => setMcuForm((f) => ({ ...f, name: e.target.value }))}
              />
              <input
                className="ops-input ops-input--sm"
                placeholder={t('admin.users.mcuEmailPlaceholder')}
                value={mcuForm.email}
                onChange={(e) => setMcuForm((f) => ({ ...f, email: e.target.value }))}
              />
              <select
                className="ops-select ops-select--sm"
                aria-label={t('admin.users.mcuRoleAria')}
                value={mcuForm.role}
                onChange={(e) => setMcuForm((f) => ({ ...f, role: e.target.value }))}
              >
                <option value="admin">{t('admin.users.mcuRoleAdmin')}</option>
                <option value="operator">{t('admin.users.mcuRoleOperator')}</option>
                <option value="moderator">{t('admin.users.mcuRoleModerator')}</option>
                <option value="viewer">{t('admin.users.mcuRoleViewer')}</option>
              </select>
              <input
                className="ops-input ops-input--sm"
                type="password"
                minLength={6}
                placeholder={t('admin.users.mcuPasswordPlaceholder')}
                value={mcuForm.password}
                onChange={(e) => setMcuForm((f) => ({ ...f, password: e.target.value }))}
                required
              />
              <button type="submit" className="ops-btn ops-btn--sm ops-btn--primary" disabled={submitting}>
                <Plus size={12} /> {t('admin.users.createMcuUserBtn')}
              </button>
            </form>
          </div>

          <div
            ref={mcuTableRef}
            className="rmx-table-wrap"
            style={{ flex: 1, minHeight: 180, overflow: 'auto' }}
            onScroll={mcuIsVirtualized ? mcuHandleScroll : undefined}
          >
            <table className="rmx-table rmx-grid rmx-table--vrow-44">
              <thead>
                <tr>
                  <th>{t('admin.users.colMcuUsername')}</th>
                  <th>{t('admin.users.colMcuName')}</th>
                  <th>{t('admin.users.colMcuEmail')}</th>
                  <th>{t('admin.users.colMcuRole')}</th>
                  <th>{t('admin.users.colStatus')}</th>
                  <th style={{ width: 90, textAlign: 'right' }}>{t('admin.users.colActions')}</th>
                </tr>
              </thead>
              <tbody>
                {filteredMcuUsers.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ padding: 20, textAlign: 'center', color: 'var(--text-muted)' }}>
                      {mcuLoading
                        ? t('common.loading')
                        : mcuUsers.length === 0
                          ? t('admin.users.mcuEmpty')
                          : t('admin.users.mcuEmptyFiltered')}
                    </td>
                  </tr>
                ) : (
                  <>
                    <VirtualSpacerRow height={mcuTopSpacerHeight} colSpan={6} rowHeight={mcuRowHeight} />
                    {mcuVisibleItems.map((u) => (
                      <tr key={u.id}>
                        <td className="ops-mono" style={{ fontWeight: 700 }}>{u.username}</td>
                        <td>{u.name || '—'}</td>
                        <td className="ops-mono" style={{ fontSize: 11 }}>{u.email || '—'}</td>
                        <td>
                          <span className="ops-badge ops-badge--sky">{u.role}</span>
                        </td>
                        <td>
                          <span className={`ops-badge ${u.enabled !== false ? 'ops-badge--emerald' : 'ops-badge--red'}`}>
                            {u.enabled !== false ? t('admin.users.statusActive') : t('admin.users.statusLocked')}
                          </span>
                        </td>
                        <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                          <div style={{ display: 'inline-flex', gap: 4 }}>
                            <button
                              type="button"
                              className="ops-btn ops-btn--xs"
                              title={u.enabled !== false ? t('admin.users.mcuLockBtnTitle') : t('admin.users.mcuUnlockBtnTitle')}
                              aria-label={u.enabled !== false ? t('admin.users.mcuLockAria', { username: u.username }) : t('admin.users.mcuUnlockAria', { username: u.username })}
                              onClick={() => setMcuLockTarget(u)}
                            >
                              {u.enabled !== false ? <Lock size={11} /> : <Unlock size={11} />}
                            </button>
                            <button
                              type="button"
                              className="ops-btn ops-btn--xs ops-btn--red-soft"
                              title={t('admin.users.mcuDeleteBtnTitle')}
                              aria-label={t('admin.users.mcuDeleteAria', { username: u.username })}
                              onClick={() => setMcuDeleteTarget(u)}
                            >
                              <Trash2 size={11} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                    <VirtualSpacerRow height={mcuBottomSpacerHeight} colSpan={6} rowHeight={mcuRowHeight} />
                  </>
                )}
              </tbody>
            </table>
          </div>
        </>
      )}

      {lockTarget && (
        <ConfirmDialog
          title={lockTarget.disabled ? t('admin.users.unlockConfirmTitle') : t('admin.users.lockConfirmTitle')}
          message={
            lockTarget.disabled
              ? t('admin.users.unlockConfirmMsg', { username: lockTarget.username })
              : t('admin.users.lockConfirmMsg', { username: lockTarget.username })
          }
          confirmLabel={lockTarget.disabled ? t('admin.users.unlockConfirmBtn') : t('admin.users.lockConfirmBtn')}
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
          title={t('admin.users.deleteConsoleTitle')}
          message={t('admin.users.deleteConsoleMsg', { username: deleteTarget.username })}
          confirmLabel={t('admin.users.deleteConsoleBtn')}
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

      {mcuLockTarget && (
        <ConfirmDialog
          title={mcuLockTarget.enabled !== false ? t('admin.users.mcuLockTitle') : t('admin.users.mcuUnlockTitle')}
          message={
            mcuLockTarget.enabled !== false
              ? t('admin.users.mcuLockMsg', { username: mcuLockTarget.username })
              : t('admin.users.mcuUnlockMsg', { username: mcuLockTarget.username })
          }
          confirmLabel={mcuLockTarget.enabled !== false ? t('admin.users.mcuLockConfirm') : t('admin.users.mcuUnlockConfirm')}
          danger={mcuLockTarget.enabled !== false}
          onCancel={() => setMcuLockTarget(null)}
          onConfirm={async () => {
            const target = mcuLockTarget;
            setMcuLockTarget(null);
            setError(null);
            try {
              await opsApi.updateMcuUser(mcuId, target.id, { enabled: target.enabled === false });
              await loadMcuUsers();
            } catch (err) {
              setError(getErrorMessage(err));
            }
          }}
        />
      )}

      {mcuDeleteTarget && (
        <ConfirmDialog
          title={t('admin.users.mcuDeleteTitle')}
          message={t('admin.users.mcuDeleteMsg', { username: mcuDeleteTarget.username })}
          confirmLabel={t('admin.users.mcuDeleteConfirmBtn')}
          danger
          onCancel={() => setMcuDeleteTarget(null)}
          onConfirm={async () => {
            const target = mcuDeleteTarget;
            setMcuDeleteTarget(null);
            setError(null);
            try {
              await opsApi.deleteMcuUser(mcuId, target.id);
              say(t('admin.users.mcuDeletedToast', { username: target.username }));
              await loadMcuUsers();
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
