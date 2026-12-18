import { useState, type FC, type FormEvent } from 'react';
import { Activity, History, Pencil, Plus, Power, Radio, Save, Trash2, Webhook, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { VirtualSpacerRow } from '@/components/VirtualSpacerRow';
import { useListVirtualizer } from '@/hooks';
import { getIntlLocale } from '@/i18n';
import {
  useDeleteWebhookMutation,
  usePingWebhookMutation,
  useSaveWebhookMutation,
  useToggleWebhookMutation,
  useUpdateWebhookMutation,
  useWebhookDaemonQuery,
  useWebhookEventsQuery,
  useWebhookEventTypesQuery,
  useWebhooksQuery,
} from '@/queries';
import type { VinteoWebhookConfig } from '@/types/vinteo';
import { getErrorMessage } from '@/utils/formatters';

const DEFAULT_EVENTS = ['conference.started', 'conference.stopped', 'participant.joined', 'participant.left'];

export const WebhooksView: FC<{ mcuId: string; say: (m: string, lvl?: 'info' | 'warn' | 'error') => void }> = ({
  mcuId,
  say,
}) => {
  const { t } = useTranslation();
  const { data: list = [] } = useWebhooksQuery(mcuId, !!mcuId);
  const { data: daemon = null } = useWebhookDaemonQuery(mcuId, !!mcuId);
  const { data: eventTypes = DEFAULT_EVENTS } = useWebhookEventTypesQuery(mcuId, !!mcuId);
  const { data: eventsLog = [] } = useWebhookEventsQuery(mcuId, 100, !!mcuId);

  const saveMut = useSaveWebhookMutation(mcuId);
  const updateMut = useUpdateWebhookMutation(mcuId);
  const toggleMut = useToggleWebhookMutation(mcuId);
  const pingMut = usePingWebhookMutation(mcuId);
  const delMut = useDeleteWebhookMutation(mcuId);

  const [tab, setTab] = useState<'subscribers' | 'events'>('subscribers');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [form, setForm] = useState({
    name: '',
    url: '',
    secret: '',
    selectedEvents: ['conference.started', 'conference.stopped', 'participant.joined'],
  });

  const {
    containerRef: subTableRef,
    isVirtualized: subIsVirtualized,
    handleScroll: subHandleScroll,
    visibleItems: subVisibleItems,
    topSpacerHeight: subTopSpacerHeight,
    bottomSpacerHeight: subBottomSpacerHeight,
    rowHeight: subRowHeight,
  } = useListVirtualizer(list, { rowHeight: 56, threshold: 30, resetKey: `sub:${mcuId}` });

  const {
    containerRef: evtTableRef,
    isVirtualized: evtIsVirtualized,
    handleScroll: evtHandleScroll,
    visibleItems: evtVisibleItems,
    topSpacerHeight: evtTopSpacerHeight,
    bottomSpacerHeight: evtBottomSpacerHeight,
    rowHeight: evtRowHeight,
  } = useListVirtualizer(eventsLog, { rowHeight: 44, threshold: 30, resetKey: `evt:${mcuId}` });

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
        await updateMut.mutateAsync({
          id: editingId,
          patch: {
            name: form.name.trim(),
            url: form.url.trim(),
            events,
            ...(form.secret.trim() ? { secret: form.secret.trim() } : {}),
          },
        });
        say(t('admin.webhooks.savedUpdate', { name: form.name.trim() }));
      } else {
        await saveMut.mutateAsync({
          name: form.name.trim(),
          url: form.url.trim(),
          events,
          enabled: true,
          ...(form.secret.trim() ? { secret: form.secret.trim() } : {}),
        });
        say(t('admin.webhooks.savedCreate'));
      }
      resetForm();
    } catch (err) {
      say(getErrorMessage(err, t('admin.webhooks.saveError')), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleToggle = async (w: VinteoWebhookConfig) => {
    setBusyId(w.id);
    try {
      await toggleMut.mutateAsync({ id: w.id, enable: !w.enabled });
      say(w.enabled ? t('admin.webhooks.toggledOff', { name: w.name }) : t('admin.webhooks.toggledOn', { name: w.name }));
    } catch (err) {
      say(getErrorMessage(err, t('admin.webhooks.toggleError')), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handlePing = async (w: VinteoWebhookConfig) => {
    setBusyId(w.id);
    try {
      const res = await pingMut.mutateAsync(w.id);
      say(
        t('admin.webhooks.pingResult', {
          name: w.name,
          status: res?.ok ? t('admin.webhooks.pingOk') : t('admin.webhooks.pingFail'),
          http: res?.status ? ` (HTTP ${res.status})` : '',
          latency: res?.latencyMs != null ? ` · ${res.latencyMs}ms` : '',
        }),
        res?.ok ? 'info' : 'warn'
      );
    } catch (err) {
      say(t('admin.webhooks.pingError', { err: getErrorMessage(err) }), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (w: VinteoWebhookConfig) => {
    setBusyId(w.id);
    try {
      await delMut.mutateAsync(w.id);
      if (editingId === w.id) resetForm();
      say(t('admin.webhooks.deleted', { name: w.name }));
    } catch (err) {
      say(getErrorMessage(err, t('admin.webhooks.deleteError')), 'error');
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
            <Webhook size={12} color="var(--icon-orange)" /> {t('admin.webhooks.tabSubscribers', { count: list.length })}
          </button>
          <button
            type="button"
            className={`ops-workbench-tab${tab === 'events' ? ' ops-workbench-tab--active' : ''}`}
            onClick={() => setTab('events')}
          >
            <History size={12} color="var(--icon-indigo)" /> {t('admin.webhooks.tabEvents', { count: eventsLog.length })}
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span
            className={`ops-badge ${daemon?.running ? 'ops-badge--emerald' : 'ops-badge--amber'}`}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
          >
            <Activity size={11} />
            {t('admin.webhooks.daemonLabel')} {daemon ? (daemon.running ? t('admin.webhooks.daemonRunning') : daemon.status || t('admin.webhooks.daemonStopped')) : '—'}
            {daemon?.queueSize != null ? ` · ${t('admin.webhooks.daemonQueue', { count: daemon.queueSize })}` : ''}
          </span>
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
                <span>{t('admin.webhooks.nameLabel')}</span>
                <input
                  className="ops-input ops-input--sm"
                  value={form.name}
                  onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder={t('admin.webhooks.namePlaceholder')}
                  required
                />
              </label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 11, flex: 1, minWidth: 220 }}>
                <span>{t('admin.webhooks.urlLabel')}</span>
                <input
                  className="ops-input ops-input--sm"
                  value={form.url}
                  onChange={(e) => setForm((f) => ({ ...f, url: e.target.value }))}
                  placeholder={t('admin.webhooks.urlPlaceholder')}
                  required
                />
              </label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 11, width: 150 }}>
                <span>{t('admin.webhooks.secretLabel')}</span>
                <input
                  className="ops-input ops-input--sm"
                  type="password"
                  value={form.secret}
                  onChange={(e) => setForm((f) => ({ ...f, secret: e.target.value }))}
                  placeholder={t('admin.webhooks.secretPlaceholder')}
                />
              </label>
              <button type="submit" className="ops-btn ops-btn--sm ops-btn--primary" disabled={saveMut.isPending || updateMut.isPending || !!busyId}>
                {editingId ? <Save size={12} /> : <Plus size={12} />} {editingId ? t('admin.webhooks.saveBtn') : t('admin.webhooks.addBtn')}
              </button>
              {editingId && (
                <button type="button" className="ops-btn ops-btn--sm ops-btn--ghost" onClick={resetForm}>
                  <X size={12} /> {t('common.cancel')}
                </button>
              )}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-muted)' }}>{t('admin.webhooks.eventsLabel')}</span>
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

          <div
            ref={subTableRef}
            className="rmx-table-wrap"
            style={{ flex: 1, minHeight: 180, overflow: 'auto' }}
            onScroll={subIsVirtualized ? subHandleScroll : undefined}
          >
            <table className="rmx-table rmx-grid rmx-table--vrow-56">
              <thead>
                <tr>
                  <th>{t('admin.webhooks.colName')}</th>
                  <th>{t('admin.webhooks.colUrl')}</th>
                  <th>{t('admin.webhooks.colEvents')}</th>
                  <th>{t('admin.webhooks.colStatus')}</th>
                  <th style={{ width: 148, textAlign: 'right' }}>{t('admin.webhooks.colActions')}</th>
                </tr>
              </thead>
              <tbody>
                {list.length === 0 ? (
                  <tr>
                    <td colSpan={5} style={{ padding: 16, textAlign: 'center', color: 'var(--text-muted)' }}>
                      {t('admin.webhooks.emptySubscribers')}
                    </td>
                  </tr>
                ) : (
                  <>
                    <VirtualSpacerRow height={subTopSpacerHeight} colSpan={5} rowHeight={subRowHeight} />
                    {subVisibleItems.map((w) => (
                      <tr key={w.id}>
                        <td style={{ fontWeight: 700, whiteSpace: 'normal' }}>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                            <Webhook size={12} color="var(--icon-orange)" /> {w.name}
                          </span>
                        </td>
                        <td className="ops-mono" style={{ fontSize: 11, whiteSpace: 'normal', wordBreak: 'break-all', maxWidth: 240 }}>{w.url}</td>
                        <td className="ops-mono" style={{ fontSize: 10.5, whiteSpace: 'normal', wordBreak: 'break-word', maxWidth: 260 }}>{w.events.join(', ')}</td>
                        <td style={{ whiteSpace: 'nowrap' }}>
                          <span className={`ops-badge ${w.enabled ? 'ops-badge--emerald' : 'ops-badge--red'}`}>
                            {w.enabled ? t('common.enabled') : t('common.disabled')}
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
                              title={t('admin.webhooks.pingTitle')}
                              onClick={() => void handlePing(w)}
                            >
                              <Radio size={11} color="var(--icon-sky)" />
                            </button>
                            <button
                              type="button"
                              className={`ops-btn ops-btn--xs ${w.enabled ? 'ops-btn--amber-soft' : 'ops-btn--emerald-soft'}`}
                              disabled={busyId === w.id}
                              title={w.enabled ? t('admin.webhooks.toggleOffTitle') : t('admin.webhooks.toggleOnTitle')}
                              onClick={() => void handleToggle(w)}
                            >
                              <Power size={11} />
                            </button>
                            <button
                              type="button"
                              className="ops-btn ops-btn--xs"
                              disabled={busyId === w.id}
                              title={t('admin.webhooks.editTitle', { name: w.name })}
                              onClick={() => startEdit(w)}
                            >
                              <Pencil size={11} color="var(--icon-amber)" />
                            </button>
                            <button
                              type="button"
                              aria-label={t('admin.webhooks.deleteAria', { name: w.name })}
                              className="ops-btn ops-btn--xs ops-btn--red-soft"
                              disabled={busyId === w.id}
                              onClick={() => void handleDelete(w)}
                            >
                              <Trash2 size={11} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                    <VirtualSpacerRow height={subBottomSpacerHeight} colSpan={5} rowHeight={subRowHeight} />
                  </>
                )}
              </tbody>
            </table>
          </div>
        </>
      )}

      {tab === 'events' && (
        <div
          ref={evtTableRef}
          className="rmx-table-wrap"
          style={{ flex: 1, minHeight: 220, overflow: 'auto' }}
          onScroll={evtIsVirtualized ? evtHandleScroll : undefined}
        >
          <table className="rmx-table rmx-grid rmx-table--vrow-44">
            <thead>
              <tr>
                <th>{t('admin.webhooks.colTime')}</th>
                <th>{t('admin.webhooks.colEventType')}</th>
                <th>{t('admin.webhooks.colUrl')}</th>
                <th>{t('admin.webhooks.colResult')}</th>
                <th>{t('admin.webhooks.colDetail')}</th>
              </tr>
            </thead>
            <tbody>
              {eventsLog.length === 0 ? (
                <tr>
                  <td colSpan={5} style={{ padding: 20, textAlign: 'center', color: 'var(--text-muted)' }}>
                    {t('admin.webhooks.emptyEvents')}
                  </td>
                </tr>
              ) : (
                <>
                  <VirtualSpacerRow height={evtTopSpacerHeight} colSpan={5} rowHeight={evtRowHeight} />
                  {evtVisibleItems.map((ev) => (
                    <tr key={ev.id}>
                      <td className="ops-mono" style={{ fontSize: 11 }}>
                        {ev.createdAt ? new Date(ev.createdAt).toLocaleString(getIntlLocale()) : '—'}
                      </td>
                      <td className="ops-mono" style={{ fontWeight: 600 }}>{ev.type}</td>
                      <td className="ops-mono" style={{ fontSize: 11 }}>{ev.url || ev.subscriberId || '—'}</td>
                      <td>
                        <span className={`ops-badge ${ev.delivered !== false && (!ev.status || ev.status < 400) ? 'ops-badge--emerald' : 'ops-badge--red'}`}>
                          {ev.status ? `HTTP ${ev.status}` : ev.delivered !== false ? t('admin.webhooks.okStatus') : t('admin.webhooks.errStatus')}
                        </span>
                      </td>
                      <td style={{ fontSize: 11, color: 'var(--text-muted)' }}>{ev.error || t('admin.webhooks.deliveredDefault')}</td>
                    </tr>
                  ))}
                  <VirtualSpacerRow height={evtBottomSpacerHeight} colSpan={5} rowHeight={evtRowHeight} />
                </>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

export default WebhooksView;
