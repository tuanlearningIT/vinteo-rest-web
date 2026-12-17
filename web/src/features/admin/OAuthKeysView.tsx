import { useCallback, useEffect, useState, type FC, type FormEvent } from 'react';
import { Copy, KeyRound, Plus, Power, RefreshCw, Server, Shield, Trash2 } from 'lucide-react';
import { useDeleteOAuthKeyMutation, useOAuthKeysQuery, useSaveOAuthKeyMutation } from '@/queries';
import { opsApi } from '@/services';
import type { VinteoApiKeyItem } from '@/types/vinteo';
import { getErrorMessage } from '@/utils/formatters';

export const OAuthKeysView: FC<{ mcuId?: string; say: (m: string, lvl?: 'info' | 'warn' | 'error') => void }> = ({
  mcuId = '',
  say,
}) => {
  const [tab, setTab] = useState<'console' | 'mcu'>('console');

  // --- Console OAuth / API Keys ---
  const { data: keys = [] } = useOAuthKeysQuery();
  const saveMut = useSaveOAuthKeyMutation();
  const delMut = useDeleteOAuthKeyMutation();
  const [name, setName] = useState('');
  const [type, setType] = useState<'apikey' | 'oauth2'>('apikey');
  const [createdSecret, setCreatedSecret] = useState<string | null>(null);

  // --- MCU Vinteo API Keys (/api/v2/apiKeys) ---
  const [mcuKeys, setMcuKeys] = useState<VinteoApiKeyItem[]>([]);
  const [mcuLoading, setMcuLoading] = useState(false);
  const [mcuKeyName, setMcuKeyName] = useState('');
  const [mcuKeyDesc, setMcuKeyDesc] = useState('');
  const [createdMcuToken, setCreatedMcuToken] = useState<string | null>(null);

  const loadMcuKeys = useCallback(async () => {
    if (!mcuId) return;
    setMcuLoading(true);
    try {
      const list = await opsApi.mcuApiKeys(mcuId);
      setMcuKeys(Array.isArray(list) ? list : []);
    } catch (err) {
      say(getErrorMessage(err, 'Không tải được API Keys của MCU Vinteo'), 'error');
    } finally {
      setMcuLoading(false);
    }
  }, [mcuId, say]);

  useEffect(() => {
    if (tab !== 'mcu' || !mcuId) return;
    const t = window.setTimeout(() => {
      void loadMcuKeys();
    }, 0);
    return () => window.clearTimeout(t);
  }, [tab, mcuId, loadMcuKeys]);

  const submitConsole = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    try {
      const res = await saveMut.mutateAsync({ name: name.trim(), type });
      setName('');
      if (res.secretOnce) setCreatedSecret(res.secretOnce);
      say('Đã tạo khóa truy cập Console mới');
    } catch (err) {
      say(getErrorMessage(err, 'Không tạo được khóa truy cập'), 'error');
    }
  };

  const handleDeleteConsole = async (id: string) => {
    try {
      await delMut.mutateAsync(id);
      say('Đã thu hồi khóa truy cập Console');
    } catch (err) {
      say(getErrorMessage(err, 'Không thu hồi được khóa'), 'error');
    }
  };

  const submitMcuKey = async (e: FormEvent) => {
    e.preventDefault();
    if (!mcuId || !mcuKeyName.trim()) return;
    try {
      const created = await opsApi.createMcuApiKey(mcuId, {
        name: mcuKeyName.trim(),
        description: mcuKeyDesc.trim() || undefined,
      });
      setMcuKeyName('');
      setMcuKeyDesc('');
      if (created?.token) setCreatedMcuToken(created.token);
      say('Đã tạo API Key mới trên MCU Vinteo');
      await loadMcuKeys();
    } catch (err) {
      say(getErrorMessage(err, 'Không tạo được API Key MCU'), 'error');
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
          <Shield size={12} /> API Keys / OAuth Console ({keys.length})
        </button>
        {mcuId && (
          <button
            type="button"
            className={`ops-workbench-tab${tab === 'mcu' ? ' ops-workbench-tab--active' : ''}`}
            onClick={() => setTab('mcu')}
          >
            <Server size={12} /> API Keys MCU Vinteo ({mcuKeys.length})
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
              <span>Tên ứng dụng / API Key</span>
              <input
                className="ops-input ops-input--sm"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="VD: Portal Integration"
                required
              />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 11, width: 130 }}>
              <span>Loại xác thực</span>
              <select
                className="ops-select ops-select--sm"
                value={type}
                onChange={(e) => setType(e.target.value as 'apikey' | 'oauth2')}
              >
                <option value="apikey">API Key</option>
                <option value="oauth2">OAuth 2.0 Client</option>
              </select>
            </label>
            <button type="submit" className="ops-btn ops-btn--sm ops-btn--primary" disabled={saveMut.isPending}>
              <Plus size={12} /> Tạo mới
            </button>
          </form>

          {createdSecret && (
            <div
              className="ops-subpanel"
              style={{ padding: 10, borderColor: 'var(--status-warning)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}
            >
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
                      Chưa có OAuth 2.0 Client hoặc API Key Console nào.
                    </td>
                  </tr>
                ) : (
                  keys.map((k) => (
                    <tr key={k.id}>
                      <td style={{ fontWeight: 700 }}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                          <KeyRound size={12} color="var(--text-accent)" /> {k.name}
                        </span>
                      </td>
                      <td><span className="ops-badge ops-badge--sky">{k.type.toUpperCase()}</span></td>
                      <td className="ops-mono" style={{ fontSize: 11 }}>{k.clientId}</td>
                      <td className="ops-mono" style={{ fontSize: 10.5 }}>{k.scopes.join(', ')}</td>
                      <td className="ops-mono" style={{ fontSize: 11 }}>{new Date(k.createdAt).toLocaleDateString('vi-VN')}</td>
                      <td style={{ textAlign: 'right' }}>
                        <button
                          type="button"
                          aria-label={`Thu hồi khóa ${k.name}`}
                          className="ops-btn ops-btn--xs ops-btn--red-soft"
                          onClick={() => void handleDeleteConsole(k.id)}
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
              <span>Tên API Key trên MCU Vinteo</span>
              <input
                className="ops-input ops-input--sm"
                value={mcuKeyName}
                onChange={(e) => setMcuKeyName(e.target.value)}
                placeholder="VD: Monitoring Bot"
                required
              />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 11, flex: 1, minWidth: 160 }}>
              <span>Mô tả</span>
              <input
                className="ops-input ops-input--sm"
                value={mcuKeyDesc}
                onChange={(e) => setMcuKeyDesc(e.target.value)}
                placeholder="Mục đích sử dụng..."
              />
            </label>
            <button type="submit" className="ops-btn ops-btn--sm ops-btn--primary">
              <Plus size={12} /> Tạo API Key MCU
            </button>
            <button type="button" className="ops-btn ops-btn--sm" disabled={mcuLoading} onClick={() => void loadMcuKeys()}>
              <RefreshCw size={12} className={mcuLoading ? 'ops-spin' : ''} />
            </button>
          </form>

          {createdMcuToken && (
            <div
              className="ops-subpanel"
              style={{ padding: 10, borderColor: 'var(--status-warning)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}
            >
              <div style={{ fontSize: 11.5 }}>
                <b>Vinteo API Key Token (hiển thị 1 lần):</b>{' '}
                <code className="ops-mono">{createdMcuToken}</code>
              </div>
              <button
                type="button"
                className="ops-btn ops-btn--xs"
                onClick={() => {
                  void navigator.clipboard?.writeText(createdMcuToken);
                  say('Đã sao chép API Key MCU');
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
                  <th>Tên Key</th>
                  <th>Mô tả</th>
                  <th>Prefix</th>
                  <th>Trạng thái</th>
                  <th style={{ width: 90, textAlign: 'right' }}>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {mcuKeys.length === 0 ? (
                  <tr>
                    <td colSpan={5} style={{ padding: 18, textAlign: 'center', color: 'var(--text-muted)' }}>
                      {mcuLoading ? 'Đang tải...' : 'Chưa có API Key nào trên MCU Vinteo.'}
                    </td>
                  </tr>
                ) : (
                  mcuKeys.map((k) => (
                    <tr key={k.id}>
                      <td style={{ fontWeight: 700 }}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                          <KeyRound size={12} color="var(--text-accent)" /> {k.name}
                        </span>
                      </td>
                      <td>{k.description || '—'}</td>
                      <td className="ops-mono" style={{ fontSize: 11 }}>{k.prefix || k.id}</td>
                      <td>
                        <span className={`ops-badge ${k.enabled !== false ? 'ops-badge--emerald' : 'ops-badge--red'}`}>
                          {k.enabled !== false ? 'Bật' : 'Tắt'}
                        </span>
                      </td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <div style={{ display: 'inline-flex', gap: 4 }}>
                          <button
                            type="button"
                            className="ops-btn ops-btn--xs"
                            title={k.enabled !== false ? 'Tắt key' : 'Bật key'}
                            onClick={async () => {
                              try {
                                await opsApi.updateMcuApiKey(mcuId, k.id, { enabled: k.enabled === false });
                                await loadMcuKeys();
                              } catch (err) {
                                say(getErrorMessage(err), 'error');
                              }
                            }}
                          >
                            <Power size={11} />
                          </button>
                          <button
                            type="button"
                            className="ops-btn ops-btn--xs ops-btn--red-soft"
                            title="Thu hồi API Key MCU"
                            onClick={async () => {
                              try {
                                await opsApi.deleteMcuApiKey(mcuId, k.id);
                                say(`Đã thu hồi API Key MCU "${k.name}"`);
                                await loadMcuKeys();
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
                  ))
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
