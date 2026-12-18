import { useState, type FC, type FormEvent } from 'react';
import { Copy, KeyRound, Plus, Power, Server, Shield, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { VirtualSpacerRow } from '@/components/VirtualSpacerRow';
import { useListVirtualizer } from '@/hooks';
import { getIntlLocale } from '@/i18n';
import {
  useCreateMcuApiKeyMutation,
  useDeleteMcuApiKeyMutation,
  useDeleteOAuthKeyMutation,
  useMcuApiKeysQuery,
  useOAuthKeysQuery,
  useSaveOAuthKeyMutation,
  useUpdateMcuApiKeyMutation,
} from '@/queries';
import { getErrorMessage } from '@/utils/formatters';

export const OAuthKeysView: FC<{ mcuId?: string; say: (m: string, lvl?: 'info' | 'warn' | 'error') => void }> = ({
  mcuId = '',
  say,
}) => {
  const { t } = useTranslation();
  const [tab, setTab] = useState<'console' | 'mcu'>('console');

  // --- Console OAuth / API Keys ---
  const { data: keys = [] } = useOAuthKeysQuery();
  const saveMut = useSaveOAuthKeyMutation();
  const delMut = useDeleteOAuthKeyMutation();
  const [name, setName] = useState('');
  const [type, setType] = useState<'apikey' | 'oauth2'>('apikey');
  const [createdSecret, setCreatedSecret] = useState<string | null>(null);

  // --- MCU Vinteo API Keys (/api/v2/apiKeys) ---
  const { data: mcuKeys = [], isLoading: mcuLoading } = useMcuApiKeysQuery(mcuId, tab === 'mcu' && !!mcuId);
  const createMcuKeyMut = useCreateMcuApiKeyMutation(mcuId);
  const updateMcuKeyMut = useUpdateMcuApiKeyMutation(mcuId);
  const deleteMcuKeyMut = useDeleteMcuApiKeyMutation(mcuId);

  const [mcuKeyName, setMcuKeyName] = useState('');
  const [mcuKeyDesc, setMcuKeyDesc] = useState('');
  const [createdMcuToken, setCreatedMcuToken] = useState<string | null>(null);

  const {
    containerRef: consoleTableRef,
    isVirtualized: consoleIsVirtualized,
    handleScroll: consoleHandleScroll,
    visibleItems: consoleVisibleItems,
    topSpacerHeight: consoleTopSpacerHeight,
    bottomSpacerHeight: consoleBottomSpacerHeight,
    rowHeight: consoleRowHeight,
  } = useListVirtualizer(keys, { rowHeight: 44, threshold: 30, resetKey: 'console-keys' });

  const {
    containerRef: mcuTableRef,
    isVirtualized: mcuIsVirtualized,
    handleScroll: mcuHandleScroll,
    visibleItems: mcuVisibleItems,
    topSpacerHeight: mcuTopSpacerHeight,
    bottomSpacerHeight: mcuBottomSpacerHeight,
    rowHeight: mcuRowHeight,
  } = useListVirtualizer(mcuKeys, { rowHeight: 44, threshold: 30, resetKey: `mcu-keys:${mcuId}` });

  const submitConsole = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    try {
      const res = await saveMut.mutateAsync({ name: name.trim(), type });
      setName('');
      if (res.secretOnce) setCreatedSecret(res.secretOnce);
      say(t('admin.oauthKeys.consoleCreated'));
    } catch (err) {
      say(getErrorMessage(err, t('admin.oauthKeys.consoleCreateError')), 'error');
    }
  };

  const handleDeleteConsole = async (id: string) => {
    try {
      await delMut.mutateAsync(id);
      say(t('admin.oauthKeys.consoleRevoked'));
    } catch (err) {
      say(getErrorMessage(err, t('admin.oauthKeys.consoleRevokeError')), 'error');
    }
  };

  const submitMcuKey = async (e: FormEvent) => {
    e.preventDefault();
    if (!mcuId || !mcuKeyName.trim()) return;
    try {
      const created = await createMcuKeyMut.mutateAsync({
        name: mcuKeyName.trim(),
        description: mcuKeyDesc.trim() || undefined,
      });
      setMcuKeyName('');
      setMcuKeyDesc('');
      if (created?.token) setCreatedMcuToken(created.token);
      say(t('admin.oauthKeys.mcuCreated'));
    } catch (err) {
      say(getErrorMessage(err, t('admin.oauthKeys.mcuCreateError')), 'error');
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
          <Shield size={12} color="var(--icon-amber)" /> {t('admin.oauthKeys.tabConsole', { count: keys.length })}
        </button>
        {mcuId && (
          <button
            type="button"
            className={`ops-workbench-tab${tab === 'mcu' ? ' ops-workbench-tab--active' : ''}`}
            onClick={() => setTab('mcu')}
          >
            <Server size={12} color="var(--icon-sky)" /> {t('admin.oauthKeys.tabMcu', { count: mcuKeys.length })}
          </button>
        )}
      </div>

      {/* CONSOLE KEYS */}
      {tab === 'console' && (
        <>
          <form
            className="ops-subpanel"
            style={{ padding: 12, display: 'flex', gap: 8, alignItems: 'flex-end', flexWrap: 'wrap' }}
            onSubmit={(e) => void submitConsole(e)}
          >
            <label style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 11, flex: 1, minWidth: 180 }}>
              <span>{t('admin.oauthKeys.consoleNameLabel')}</span>
              <input
                className="ops-input ops-input--sm"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={t('admin.oauthKeys.consoleNamePlaceholder')}
                required
              />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 11, width: 130 }}>
              <span>{t('admin.oauthKeys.authTypeLabel')}</span>
              <select
                className="ops-select ops-select--sm"
                value={type}
                onChange={(e) => setType(e.target.value as 'apikey' | 'oauth2')}
              >
                <option value="apikey">{t('admin.oauthKeys.typeApiKey')}</option>
                <option value="oauth2">{t('admin.oauthKeys.typeOAuth2')}</option>
              </select>
            </label>
            <button type="submit" className="ops-btn ops-btn--sm ops-btn--primary" disabled={saveMut.isPending}>
              <Plus size={12} /> {t('admin.oauthKeys.createBtn')}
            </button>
          </form>

          {createdSecret && (
            <div
              className="ops-subpanel"
              style={{ padding: 10, borderColor: 'var(--status-warning)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}
            >
              <div style={{ fontSize: 11.5 }}>
                <b>{t('admin.oauthKeys.secretBannerPrefix')} <code className="ops-mono">X-API-Key</code>{t('admin.oauthKeys.secretBannerSuffix')}</b>{' '}
                <code className="ops-mono">{createdSecret}</code>
              </div>
              <button
                type="button"
                className="ops-btn ops-btn--xs"
                onClick={() => {
                  void navigator.clipboard?.writeText(createdSecret);
                  say(t('admin.oauthKeys.copiedSecretToast'));
                }}
              >
                <Copy size={11} color="var(--icon-indigo)" /> {t('common.copy')}
              </button>
            </div>
          )}

          <div
            ref={consoleTableRef}
            className="rmx-table-wrap"
            style={{ flex: 1, minHeight: 180, overflow: 'auto' }}
            onScroll={consoleIsVirtualized ? consoleHandleScroll : undefined}
          >
            <table className="rmx-table rmx-grid rmx-table--vrow-44">
              <thead>
                <tr>
                  <th>{t('admin.oauthKeys.colName')}</th>
                  <th>{t('admin.oauthKeys.colType')}</th>
                  <th>{t('admin.oauthKeys.colClientId')}</th>
                  <th>{t('admin.oauthKeys.colScopes')}</th>
                  <th>{t('admin.oauthKeys.colCreatedAt')}</th>
                  <th style={{ width: 60, textAlign: 'right' }}>{t('admin.oauthKeys.colRevoke')}</th>
                </tr>
              </thead>
              <tbody>
                {keys.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ padding: 16, textAlign: 'center', color: 'var(--text-muted)' }}>
                      {t('admin.oauthKeys.emptyConsole')}
                    </td>
                  </tr>
                ) : (
                  <>
                    <VirtualSpacerRow height={consoleTopSpacerHeight} colSpan={6} rowHeight={consoleRowHeight} />
                    {consoleVisibleItems.map((k) => (
                      <tr key={k.id}>
                        <td style={{ fontWeight: 700 }}>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                            <KeyRound size={12} color="var(--icon-indigo)" /> {k.name}
                          </span>
                        </td>
                        <td><span className="ops-badge ops-badge--sky">{k.type.toUpperCase()}</span></td>
                        <td className="ops-mono" style={{ fontSize: 11 }}>{k.clientId}</td>
                        <td className="ops-mono" style={{ fontSize: 10.5 }}>{k.scopes.join(', ')}</td>
                        <td className="ops-mono" style={{ fontSize: 11 }}>{new Date(k.createdAt).toLocaleDateString(getIntlLocale())}</td>
                        <td style={{ textAlign: 'right' }}>
                          <button
                            type="button"
                            aria-label={t('admin.oauthKeys.revokeAria', { name: k.name })}
                            className="ops-btn ops-btn--xs ops-btn--red-soft"
                            onClick={() => void handleDeleteConsole(k.id)}
                          >
                            <Trash2 size={11} />
                          </button>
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

      {/* MCU VINTEO API KEYS */}
      {tab === 'mcu' && mcuId && (
        <>
          <form
            className="ops-subpanel"
            style={{ padding: 12, display: 'flex', gap: 8, alignItems: 'flex-end', flexWrap: 'wrap' }}
            onSubmit={(e) => void submitMcuKey(e)}
          >
            <label style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 11, flex: 1, minWidth: 160 }}>
              <span>{t('admin.oauthKeys.mcuNameLabel')}</span>
              <input
                className="ops-input ops-input--sm"
                value={mcuKeyName}
                onChange={(e) => setMcuKeyName(e.target.value)}
                placeholder={t('admin.oauthKeys.mcuNamePlaceholder')}
                required
              />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 11, flex: 1, minWidth: 160 }}>
              <span>{t('admin.oauthKeys.mcuDescLabel')}</span>
              <input
                className="ops-input ops-input--sm"
                value={mcuKeyDesc}
                onChange={(e) => setMcuKeyDesc(e.target.value)}
                placeholder={t('admin.oauthKeys.mcuDescPlaceholder')}
              />
            </label>
            <button type="submit" className="ops-btn ops-btn--sm ops-btn--primary" disabled={createMcuKeyMut.isPending}>
              <Plus size={12} /> {t('admin.oauthKeys.mcuCreateBtn')}
            </button>
          </form>

          {createdMcuToken && (
            <div
              className="ops-subpanel"
              style={{ padding: 10, borderColor: 'var(--status-warning)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}
            >
              <div style={{ fontSize: 11.5 }}>
                <b>{t('admin.oauthKeys.mcuTokenBannerTitle')}</b>{' '}
                <code className="ops-mono">{createdMcuToken}</code>
              </div>
              <button
                type="button"
                className="ops-btn ops-btn--xs"
                onClick={() => {
                  void navigator.clipboard?.writeText(createdMcuToken);
                  say(t('admin.oauthKeys.copiedMcuTokenToast'));
                }}
              >
                <Copy size={11} color="var(--icon-indigo)" /> {t('common.copy')}
              </button>
            </div>
          )}

          <div
            ref={mcuTableRef}
            className="rmx-table-wrap"
            style={{ flex: 1, minHeight: 180, overflow: 'auto' }}
            onScroll={mcuIsVirtualized ? mcuHandleScroll : undefined}
          >
            <table className="rmx-table rmx-grid rmx-table--vrow-44">
              <thead>
                <tr>
                  <th>{t('admin.oauthKeys.colKeyName')}</th>
                  <th>{t('admin.oauthKeys.colDesc')}</th>
                  <th>{t('admin.oauthKeys.colPrefix')}</th>
                  <th>{t('admin.oauthKeys.colStatus')}</th>
                  <th style={{ width: 90, textAlign: 'right' }}>{t('admin.oauthKeys.colActions')}</th>
                </tr>
              </thead>
              <tbody>
                {mcuKeys.length === 0 ? (
                  <tr>
                    <td colSpan={5} style={{ padding: 18, textAlign: 'center', color: 'var(--text-muted)' }}>
                      {mcuLoading ? t('common.loading') : t('admin.oauthKeys.emptyMcu')}
                    </td>
                  </tr>
                ) : (
                  <>
                    <VirtualSpacerRow height={mcuTopSpacerHeight} colSpan={5} rowHeight={mcuRowHeight} />
                    {mcuVisibleItems.map((k) => (
                      <tr key={k.id}>
                        <td style={{ fontWeight: 700 }}>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                            <KeyRound size={12} color="var(--icon-amber)" /> {k.name}
                          </span>
                        </td>
                        <td>{k.description || '—'}</td>
                        <td className="ops-mono" style={{ fontSize: 11 }}>{k.prefix || k.id}</td>
                        <td>
                          <span className={`ops-badge ${k.enabled !== false ? 'ops-badge--emerald' : 'ops-badge--red'}`}>
                            {k.enabled !== false ? t('admin.oauthKeys.keyEnabledOn') : t('admin.oauthKeys.keyEnabledOff')}
                          </span>
                        </td>
                        <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                          <div style={{ display: 'inline-flex', gap: 4 }}>
                            <button
                              type="button"
                              className="ops-btn ops-btn--xs"
                              title={k.enabled !== false ? t('admin.oauthKeys.toggleOffTitle') : t('admin.oauthKeys.toggleOnTitle')}
                              onClick={async () => {
                                try {
                                  await updateMcuKeyMut.mutateAsync({ id: k.id, patch: { enabled: k.enabled === false } });
                                } catch (err) {
                                  say(getErrorMessage(err), 'error');
                                }
                              }}
                            >
                              <Power size={11} color={k.enabled !== false ? 'var(--icon-amber)' : 'var(--icon-emerald)'} />
                            </button>
                            <button
                              type="button"
                              className="ops-btn ops-btn--xs ops-btn--red-soft"
                              title={t('admin.oauthKeys.revokeMcuTitle')}
                              onClick={async () => {
                                try {
                                  await deleteMcuKeyMut.mutateAsync(k.id);
                                  say(t('admin.oauthKeys.mcuRevoked', { name: k.name }));
                                } catch (err) {
                                  say(getErrorMessage(err), 'error');
                                }
                              }}
                            >
                              <Trash2 size={11} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                    <VirtualSpacerRow height={mcuBottomSpacerHeight} colSpan={5} rowHeight={mcuRowHeight} />
                  </>
                )}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
};

export default OAuthKeysView;
