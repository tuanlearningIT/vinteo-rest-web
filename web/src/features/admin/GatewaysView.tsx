import { useState, type FC, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Network, Pencil, Plus, Power, Save, Trash2, X } from 'lucide-react';
import { VirtualSpacerRow } from '@/components/VirtualSpacerRow';
import { useListVirtualizer } from '@/hooks';
import {
  useDeleteGatewayMutation,
  useGatewaysQuery,
  useSaveGatewayMutation,
  useUpdateGatewayMutation,
} from '@/queries';
import type { VinteoGateway } from '@/types/vinteo';
import { getErrorMessage } from '@/utils/formatters';

interface GwFormState {
  name: string;
  protocol: 'SIP' | 'H323' | 'WebRTC' | 'RTMP';
  address: string;
  port: number;
  maxCalls: number;
  prefix: string;
  bandwidth: number;
  tls: boolean;
}

const EMPTY_FORM: GwFormState = {
  name: '',
  protocol: 'SIP',
  address: '',
  port: 5060,
  maxCalls: 60,
  prefix: '',
  bandwidth: 2048,
  tls: false,
};

export const GatewaysView: FC<{ mcuId: string; say: (m: string, lvl?: 'info' | 'warn' | 'error') => void }> = ({
  mcuId,
  say,
}) => {
  const { t } = useTranslation();
  const { data: gateways = [] } = useGatewaysQuery(mcuId, !!mcuId);
  const saveMut = useSaveGatewayMutation(mcuId);
  const updateMut = useUpdateGatewayMutation(mcuId);
  const delMut = useDeleteGatewayMutation(mcuId);
  const [form, setForm] = useState<GwFormState>(EMPTY_FORM);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const {
    containerRef: tableRef,
    isVirtualized,
    handleScroll,
    visibleItems,
    topSpacerHeight,
    bottomSpacerHeight,
    rowHeight,
  } = useListVirtualizer(gateways, { rowHeight: 44, threshold: 30, resetKey: mcuId });

  const resetForm = () => {
    setForm(EMPTY_FORM);
    setEditingId(null);
  };

  const startEdit = (g: VinteoGateway) => {
    setEditingId(g.id);
    setForm({
      name: g.name || '',
      protocol: g.protocol || 'SIP',
      address: g.address || '',
      port: g.port || 5060,
      maxCalls: g.maxCalls || 60,
      prefix: g.prefix || '',
      bandwidth: g.bandwidth || 2048,
      tls: !!g.tls,
    });
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || !form.address.trim()) return;
    const payload: Partial<VinteoGateway> = {
      name: form.name.trim(),
      protocol: form.protocol,
      address: form.address.trim(),
      port: Math.max(1, Math.min(65535, Number(form.port) || 5060)),
      maxCalls: Math.max(1, Math.min(2000, Number(form.maxCalls) || 60)),
      prefix: form.prefix.trim() || undefined,
      bandwidth: Math.max(64, Math.min(16384, Number(form.bandwidth) || 2048)),
      tls: form.tls,
    };
    try {
      if (editingId) {
        setBusyId(editingId);
        await updateMut.mutateAsync({ id: editingId, patch: payload });
        say(t('admin.gateways.savedUpdate', { name: payload.name }));
      } else {
        await saveMut.mutateAsync({ ...payload, status: 'active', enabled: true });
        say(t('admin.gateways.savedCreate', { name: payload.name }));
      }
      resetForm();
    } catch (err) {
      say(t('admin.gateways.saveError', { err: getErrorMessage(err) }), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const toggleEnabled = async (g: VinteoGateway) => {
    const nextEnabled = g.enabled !== undefined ? !g.enabled : g.status !== 'active';
    setBusyId(g.id);
    try {
      await updateMut.mutateAsync({
        id: g.id,
        patch: {
          enabled: nextEnabled,
          status: nextEnabled ? 'active' : 'inactive',
        },
      });
      say(t(nextEnabled ? 'admin.gateways.toggledOn' : 'admin.gateways.toggledOff', { name: g.name }));
    } catch (err) {
      say(t('admin.gateways.toggleError', { err: getErrorMessage(err) }), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const remove = async (g: VinteoGateway) => {
    setBusyId(g.id);
    try {
      await delMut.mutateAsync(g.id);
      if (editingId === g.id) resetForm();
      say(t('admin.gateways.deleted', { name: g.name }));
    } catch (err) {
      say(t('admin.gateways.deleteError', { err: getErrorMessage(err) }), 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, flex: 1, minHeight: 0 }}>
      <form
        className="ops-subpanel"
        style={{ padding: 12, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end' }}
        onSubmit={(e) => void submit(e)}
      >
        <label style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 11, flex: 1, minWidth: 140 }}>
          <span>{t('admin.gateways.nameLabel')}</span>
          <input
            className="ops-input ops-input--sm"
            value={form.name}
            onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
            placeholder={t('admin.gateways.namePlaceholder')}
            required
          />
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 11, width: 94 }}>
          <span>{t('admin.gateways.protocolLabel')}</span>
          <select
            className="ops-select ops-select--sm"
            value={form.protocol}
            onChange={(e) => setForm((f) => ({ ...f, protocol: e.target.value as GwFormState['protocol'] }))}
          >
            <option value="SIP">SIP</option>
            <option value="H323">H.323</option>
            <option value="WebRTC">WebRTC</option>
            <option value="RTMP">RTMP</option>
          </select>
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 11, flex: 1, minWidth: 140 }}>
          <span>{t('admin.gateways.addressLabel')}</span>
          <input
            className="ops-input ops-input--sm"
            value={form.address}
            onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))}
            placeholder={t('admin.gateways.addressPlaceholder')}
            required
          />
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 11, width: 72 }}>
          <span>{t('admin.gateways.portLabel')}</span>
          <input
            type="number"
            className="ops-input ops-input--sm"
            value={form.port}
            onChange={(e) => setForm((f) => ({ ...f, port: Number(e.target.value) }))}
          />
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 11, width: 78 }}>
          <span>{t('admin.gateways.prefixLabel')}</span>
          <input
            className="ops-input ops-input--sm"
            value={form.prefix}
            onChange={(e) => setForm((f) => ({ ...f, prefix: e.target.value }))}
            placeholder={t('admin.gateways.prefixPlaceholder')}
          />
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 11, width: 88 }}>
          <span>{t('admin.gateways.bwLabel')}</span>
          <input
            type="number"
            className="ops-input ops-input--sm"
            value={form.bandwidth}
            onChange={(e) => setForm((f) => ({ ...f, bandwidth: Number(e.target.value) }))}
          />
        </label>
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11.5, height: 28, padding: '0 4px' }}>
          <input type="checkbox" checked={form.tls} onChange={(e) => setForm((f) => ({ ...f, tls: e.target.checked }))} />
          {t('admin.gateways.tlsLabel')}
        </label>
        <button type="submit" className="ops-btn ops-btn--sm ops-btn--primary" disabled={saveMut.isPending || updateMut.isPending || !!busyId}>
          {editingId ? <Save size={12} /> : <Plus size={12} />} {editingId ? t('admin.gateways.saveBtn') : t('admin.gateways.addBtn')}
        </button>
        {editingId && (
          <button type="button" className="ops-btn ops-btn--sm ops-btn--ghost" onClick={resetForm}>
            <X size={12} /> {t('common.cancel')}
          </button>
        )}
      </form>

      <div
        ref={tableRef}
        className="rmx-table-wrap"
        style={{ flex: 1, minHeight: 180, overflow: 'auto' }}
        onScroll={isVirtualized ? handleScroll : undefined}
      >
        <table className="rmx-table rmx-grid rmx-table--vrow-44">
          <thead>
            <tr>
              <th>{t('admin.gateways.colName')}</th>
              <th>{t('admin.gateways.colProtocol')}</th>
              <th>{t('admin.gateways.colAddrPort')}</th>
              <th>{t('admin.gateways.colPrefixBw')}</th>
              <th>{t('admin.gateways.colStatus')}</th>
              <th>{t('admin.gateways.colCalls')}</th>
              <th style={{ width: 120, textAlign: 'right' }}>{t('admin.gateways.colActions')}</th>
            </tr>
          </thead>
          <tbody>
            {gateways.length === 0 ? (
              <tr>
                <td colSpan={7} style={{ padding: 20, textAlign: 'center', color: 'var(--text-muted)' }}>
                  {t('admin.gateways.empty')}
                </td>
              </tr>
            ) : (
              <>
                <VirtualSpacerRow height={topSpacerHeight} colSpan={7} rowHeight={rowHeight} />
                {visibleItems.map((g) => {
                  const isOn = g.enabled !== undefined ? g.enabled : g.status === 'active';
                  return (
                    <tr key={g.id}>
                      <td style={{ fontWeight: 700 }}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                          <Network size={12} color="var(--icon-teal)" /> {g.name}
                          {g.tls && <span className="ops-badge ops-badge--amber">TLS</span>}
                        </span>
                      </td>
                      <td>
                        <span className="ops-badge ops-badge--sky">{g.protocol}</span>
                      </td>
                      <td className="ops-mono">
                        {g.address}:{g.port}
                      </td>
                      <td className="ops-mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                        {g.prefix ? `${g.prefix} · ` : ''}
                        {g.bandwidth ? `${g.bandwidth} kbps` : '—'}
                      </td>
                      <td>
                        <span className={`ops-badge ${isOn ? 'ops-badge--emerald' : 'ops-badge--red'}`}>
                          {isOn ? t('admin.gateways.statusOn') : t('admin.gateways.statusOff')}
                        </span>
                      </td>
                      <td className="ops-mono">
                        {g.activeCalls}/{g.maxCalls}
                      </td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <div style={{ display: 'inline-flex', gap: 4 }}>
                          <button
                            type="button"
                            className={`ops-btn ops-btn--xs ${isOn ? 'ops-btn--amber-soft' : 'ops-btn--emerald-soft'}`}
                            disabled={busyId === g.id}
                            title={isOn ? t('admin.gateways.turnOffTitle') : t('admin.gateways.turnOnTitle')}
                            onClick={() => void toggleEnabled(g)}
                          >
                            <Power size={11} />
                          </button>
                          <button
                            type="button"
                            className="ops-btn ops-btn--xs"
                            disabled={busyId === g.id}
                            title={t('admin.gateways.editTitle', { name: g.name })}
                            onClick={() => startEdit(g)}
                          >
                            <Pencil size={11} color="var(--icon-amber)" />
                          </button>
                          <button
                            type="button"
                            className="ops-btn ops-btn--xs ops-btn--red-soft"
                            disabled={busyId === g.id}
                            title={t('admin.gateways.deleteTitleAttr', { name: g.name })}
                            onClick={() => void remove(g)}
                          >
                            <Trash2 size={11} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                <VirtualSpacerRow height={bottomSpacerHeight} colSpan={7} rowHeight={rowHeight} />
              </>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default GatewaysView;
