import { useCallback, useEffect, useState, type FC, type FormEvent } from 'react';
import { Activity, History, Pencil, Plus, Power, Radio, RefreshCw, Save, Trash2, Webhook, X } from 'lucide-react';
import { useDeleteWebhookMutation, useSaveWebhookMutation, useWebhooksQuery } from '@/queries';
import { opsApi } from '@/services';
import type { VinteoWebhookConfig, VinteoWebhookDaemonStatus, VinteoWebhookEventItem } from '@/types/vinteo';
import { getErrorMessage } from '@/utils/formatters';

const DEFAULT_EVENTS = ['conference.started', 'conference.stopped', 'participant.joined', 'participant.left'];

export const WebhooksView: FC<{ mcuId: string; say: (m: string, lvl?: 'info' | 'warn' | 'error') => void }> = ({
  mcuId,
  say,
}) => {
  const { data: list = [], refetch } = useWebhooksQuery(mcuId, !!mcuId);
  const saveMut = useSaveWebhookMutation(mcuId);
  const delMut = useDeleteWebhookMutation(mcuId);

  const [tab, setTab] = useState<'subscribers' | 'events'>('subscribers');
  const [daemon, setDaemon] = useState<VinteoWebhookDaemonStatus | null>(null);
  const [eventTypes, setEventTypes] = useState<string[]>(DEFAULT_EVENTS);
  const [eventsLog, setEventsLog] = useState<VinteoWebhookEventItem[]>([]);
  const [loadingMeta, setLoadingMeta] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [form, setForm] = useState({
    name: '',
    url: '',
    secret: '',
    selectedEvents: ['conference.started', 'conference.stopped', 'participant.joined'],
  });

  const loadMeta = useCallback(async () => {
    if (!mcuId) return;
    setLoadingMeta(true);
    try {
      const [d, types, evts] = await Promise.all([
        opsApi.webhookDaemon(mcuId).catch(() => null),
        opsApi.webhookEventTypes(mcuId).catch(() => DEFAULT_EVENTS),
        opsApi.webhookEvents(mcuId, 100).catch(() => [] as VinteoWebhookEventItem[]),
      ]);
      if (d) setDaemon(d);
      if (Array.isArray(types) && types.length > 0) {
        const filtered = types.filter((t) => !/^(recording|webcast)\b/i.test(t));
        setEventTypes(filtered.length > 0 ? filtered : DEFAULT_EVENTS);
      }
      if (Array.isArray(evts)) setEventsLog(evts);
    } finally {
      setLoadingMeta(false);
    }
  }, [mcuId]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      void loadMeta();
    }, 0);
    return () => window.clearTimeout(t);
  }, [loadMeta]);

  const toggleEventChip = (ev: string) => {
    setForm((f) => ({
      ...f,
      selectedEvents: f.selectedEvents.includes(ev)
        ? f.selectedEvents.filter((x) => x !== ev)
        : [...f.selectedEvents, ev],
    }));
  };

  const resetForm = () => {
    setEditingId(null);
    setForm({
      name: '',
      url: '',
      secret: '',
      selectedEvents: ['conference.started', 'conference.stopped', 'participant.joined'],
    });
  };

  const startEdit = (w: VinteoWebhookConfig) => {
    setEditingId(w.id);
    setForm({
      name: w.name,
      url: w.url,
      secret: '',
      selectedEvents: w.events.length ? w.events : DEFAULT_EVENTS.slice(0, 3),
    });
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || !form.url.trim()) return;
    const events = form.selectedEvents.length ? form.selectedEvents : DEFAULT_EVENTS.slice(0, 1);
    try {
      if (editingId) {
        setBusyId(editingId);
        await opsApi.updateWebhook(mcuId, editingId, {
          name: form.name.trim(),
          url: form.url.trim(),
          events,
          ...(form.secret.trim() ? { secret: form.secret.trim() } : {}),
        });
        await refetch();
        say(`Đã cập nhật Webhook "${form.name.trim()}"`);
      } else {
        await saveMut.mutateAsync({
          name: form.name.trim(),
          url: form.url.trim(),
          events,
          enabled: true,
          ...(form.secret.trim() ? { secret: form.secret.trim() } : {}),
        });
        say('Đã thêm Webhook subscriber trên MCU Vinteo');
      }
      resetForm();
      void loadMeta();
    } catch (err) {
      say(getErrorMessage(err, 'Không lưu được Webhook'), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleToggle = async (w: VinteoWebhookConfig) => {
    setBusyId(w.id);
    try {
      if (w.enabled) await opsApi.disableWebhook(mcuId, w.id);
      else await opsApi.enableWebhook(mcuId, w.id);
      await refetch();
      void loadMeta();
      say(`${w.enabled ? 'Đã tắt' : 'Đã bật'} Webhook "${w.name}"`);
    } catch (err) {
      say(getErrorMessage(err, 'Không đổi được trạng thái Webhook'), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handlePing = async (w: VinteoWebhookConfig) => {
    setBusyId(w.id);
    try {
      const res = await opsApi.pingWebhook(mcuId, w.id);
      say(
        `Ping "${w.name}": ${res?.ok ? 'Thành công' : 'Thất bại'}${res?.status ? ` (HTTP ${res.status})` : ''}${res?.latencyMs != null ? ` · ${res.latencyMs}ms` : ''}`,
        res?.ok ? 'info' : 'warn'
      );
      await refetch();
      void loadMeta();
    } catch (err) {
      say(`Ping lỗi: ${getErrorMessage(err)}`, 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (w: VinteoWebhookConfig) => {
    setBusyId(w.id);
    try {
      await delMut.mutateAsync(w.id);
      if (editingId === w.id) resetForm();
      say(`Đã xóa Webhook "${w.name}"`);
      void loadMeta();
    } catch (err) {
      say(getErrorMessage(err, 'Không xóa được Webhook'), 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, flex: 1, minHeight: 0 }}>
      {/* Daemon Status + Sub-tabs */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
        <div className="ops-workbench-tabs">
          <button
            type="button"
            className={`ops-workbench-tab${tab === 'subscribers' ? ' ops-workbench-tab--active' : ''}`}
            onClick={() => setTab('subscribers')}
          >
            <Webhook size={12} /> Subscribers ({list.length})
          </button>
          <button
            type="button"
            className={`ops-workbench-tab${tab === 'events' ? ' ops-workbench-tab--active' : ''}`}
            onClick={() => setTab('events')}
          >
            <History size={12} /> Lịch sử sự kiện ({eventsLog.length})
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span
            className={`ops-badge ${daemon?.running ? 'ops-badge--emerald' : 'ops-badge--amber'}`}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
          >
            <Activity size={11} />
            Daemon: {daemon ? (daemon.running ? 'Đang chạy' : daemon.status || 'Dừng') : '—'}
            {daemon?.queueSize != null ? ` · Hàng đợi: ${daemon.queueSize}` : ''}
          </span>
          <button
            type="button"
            className="ops-btn ops-btn--xs"
            disabled={loadingMeta}
            onClick={() => {
              void refetch();
              void loadMeta();
            }}
          >
            <RefreshCw size={11} className={loadingMeta ? 'ops-spin' : ''} /> Làm mới
          </button>
        </div>
      </div>

      {tab === 'subscribers' && (
        <>
          <form
            className="ops-subpanel"
            style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}
            onSubmit={(e) => void submit(e)}
          >
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end' }}>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 11, width: 160 }}>
                <span>Tên Webhook</span>
                <input
                  className="ops-input ops-input--sm"
                  value={form.name}
                  onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder="VD: SIEM Alert"
                  required
                />
              </label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 11, flex: 1, minWidth: 220 }}>
                <span>Endpoint URL (http/https)</span>
                <input
                  className="ops-input ops-input--sm"
                  value={form.url}
                  onChange={(e) => setForm((f) => ({ ...f, url: e.target.value }))}
                  placeholder="https://example.local/hook"
                  required
                />
              </label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 11, width: 150 }}>
                <span>Secret (tùy chọn)</span>
                <input
                  className="ops-input ops-input--sm"
                  type="password"
                  value={form.secret}
                  onChange={(e) => setForm((f) => ({ ...f, secret: e.target.value }))}
                  placeholder="HMAC secret..."
                />
              </label>
              <button type="submit" className="ops-btn ops-btn--sm ops-btn--primary" disabled={saveMut.isPending || !!busyId}>
                {editingId ? <Save size={12} /> : <Plus size={12} />} {editingId ? 'Lưu Webhook' : 'Thêm Webhook'}
              </button>
              {editingId && (
                <button type="button" className="ops-btn ops-btn--sm ops-btn--ghost" onClick={resetForm}>
                  <X size={12} /> Hủy
                </button>
              )}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-muted)' }}>Sự kiện:</span>
              {eventTypes.map((ev) => {
                const active = form.selectedEvents.includes(ev);
                return (
                  <button
                    key={ev}
                    type="button"
                    className={`ops-btn ops-btn--xs ${active ? 'ops-btn--primary' : ''}`}
                    onClick={() => toggleEventChip(ev)}
                  >
                    {ev}
                  </button>
                );
              })}
            </div>
          </form>

          <div className="rmx-table-wrap" style={{ flex: 1, minHeight: 180, overflow: 'auto' }}>
            <table className="rmx-table rmx-grid">
              <thead>
                <tr>
                  <th>Tên</th>
                  <th>URL</th>
                  <th>Sự kiện</th>
                  <th>Trạng thái</th>
                  <th style={{ width: 148, textAlign: 'right' }}>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {list.length === 0 ? (
                  <tr>
                    <td colSpan={5} style={{ padding: 16, textAlign: 'center', color: 'var(--text-muted)' }}>
                      Chưa có webhook subscriber nào trên MCU.
                    </td>
                  </tr>
                ) : (
                  list.map((w) => (
                    <tr key={w.id}>
                      <td style={{ fontWeight: 700, whiteSpace: 'normal' }}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                          <Webhook size={12} color="var(--text-accent)" /> {w.name}
                        </span>
                      </td>
                      <td className="ops-mono" style={{ fontSize: 11, whiteSpace: 'normal', wordBreak: 'break-all', maxWidth: 240 }}>{w.url}</td>
                      <td className="ops-mono" style={{ fontSize: 10.5, whiteSpace: 'normal', wordBreak: 'break-word', maxWidth: 260 }}>{w.events.join(', ')}</td>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        <span className={`ops-badge ${w.enabled ? 'ops-badge--emerald' : 'ops-badge--red'}`}>
                          {w.enabled ? 'Đang bật' : 'Đã tắt'}
                        </span>
                        {w.lastStatus != null && (
                          <span className="ops-mono" style={{ fontSize: 10, color: 'var(--text-muted)', marginLeft: 5 }}>
                            HTTP {w.lastStatus}
                          </span>
                        )}
                      </td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <div style={{ display: 'inline-flex', gap: 4 }}>
                          <button
                            type="button"
                            className="ops-btn ops-btn--xs"
                            disabled={busyId === w.id}
                            title="Ping kiểm tra kết nối"
                            onClick={() => void handlePing(w)}
                          >
                            <Radio size={11} />
                          </button>
                          <button
                            type="button"
                            className={`ops-btn ops-btn--xs ${w.enabled ? 'ops-btn--amber' : 'ops-btn--emerald-soft'}`}
                            disabled={busyId === w.id}
                            title={w.enabled ? 'Tắt subscriber' : 'Bật subscriber'}
                            onClick={() => void handleToggle(w)}
                          >
                            <Power size={11} />
                          </button>
                          <button
                            type="button"
                            className="ops-btn ops-btn--xs"
                            disabled={busyId === w.id}
                            title={`Sửa ${w.name}`}
                            onClick={() => startEdit(w)}
                          >
                            <Pencil size={11} />
                          </button>
                          <button
                            type="button"
                            aria-label={`Xóa webhook ${w.name}`}
                            className="ops-btn ops-btn--xs ops-btn--red-soft"
                            disabled={busyId === w.id}
                            onClick={() => void handleDelete(w)}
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

      {tab === 'events' && (
        <div className="rmx-table-wrap" style={{ flex: 1, minHeight: 220, overflow: 'auto' }}>
          <table className="rmx-table rmx-grid">
            <thead>
              <tr>
                <th>Thời gian</th>
                <th>Loại sự kiện</th>
                <th>Endpoint URL</th>
                <th>Kết quả</th>
                <th>Chi tiết</th>
              </tr>
            </thead>
            <tbody>
              {eventsLog.length === 0 ? (
                <tr>
                  <td colSpan={5} style={{ padding: 20, textAlign: 'center', color: 'var(--text-muted)' }}>
                    Chưa có nhật ký sự kiện webhook nào.
                  </td>
                </tr>
              ) : (
                eventsLog.map((ev) => (
                  <tr key={ev.id}>
                    <td className="ops-mono" style={{ fontSize: 11 }}>
                      {ev.createdAt ? new Date(ev.createdAt).toLocaleString('vi-VN') : '—'}
                    </td>
                    <td className="ops-mono" style={{ fontWeight: 600 }}>{ev.type}</td>
                    <td className="ops-mono" style={{ fontSize: 11 }}>{ev.url || ev.subscriberId || '—'}</td>
                    <td>
                      <span className={`ops-badge ${ev.delivered !== false && (!ev.status || ev.status < 400) ? 'ops-badge--emerald' : 'ops-badge--red'}`}>
                        {ev.status ? `HTTP ${ev.status}` : ev.delivered !== false ? 'OK' : 'Lỗi'}
                      </span>
                    </td>
                    <td style={{ fontSize: 11, color: 'var(--text-muted)' }}>{ev.error || 'Đã gửi'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

export default WebhooksView;
