import { useDeferredValue, useMemo, useState, type FC, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Loader2, Plus, Search, Trash2 } from 'lucide-react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { VirtualSpacerRow } from '@/components/VirtualSpacerRow';
import { useListVirtualizer } from '@/hooks';
import { opsApi } from '@/services';
import type { ConferenceSummary } from '@/types/vinteo';
import { getErrorMessage } from '@/utils/formatters';

export interface ConferencesAdminViewProps {
  mcuId: string;
  confs: ConferenceSummary[];
  onRefreshData: () => void;
  say: (msg: string, level?: 'info' | 'warn' | 'error') => void;
}

export const ConferencesAdminView: FC<ConferencesAdminViewProps> = ({ mcuId, confs, onRefreshData, say }) => {
  const { t } = useTranslation();
  const [form, setForm] = useState({ name: '', number: '', pin: '' });
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ConferenceSummary | null>(null);

  const filtered = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    if (!q) return confs;
    return confs.filter((c) => `${c.number || ''} ${c.id} ${c.name || ''}`.toLowerCase().includes(q));
  }, [confs, deferredSearch]);

  const {
    containerRef: tableRef,
    isVirtualized,
    handleScroll,
    visibleItems,
    topSpacerHeight,
    bottomSpacerHeight,
    rowHeight,
  } = useListVirtualizer(filtered, {
    rowHeight: 44,
    threshold: 30,
    resetKey: `${mcuId}:${deferredSearch}`,
  });

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (creating || !form.name.trim()) return;
    setError(null);
    setCreating(true);
    try {
      await opsApi.createConferenceFull(mcuId, {
        name: form.name.trim(),
        number: form.number.trim() || undefined,
        pin: form.pin.trim() || undefined,
      });
      setForm({ name: '', number: '', pin: '' });
      say(t('admin.conferences.createdMsg'));
      onRefreshData();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setCreating(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, flex: 1, minHeight: 0, overflow: 'hidden' }}>
      {error && <div className="ops-error-box" style={{ flexShrink: 0 }}>{error}</div>}
      <form
        className="ops-subpanel"
        style={{ padding: 10, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', flexShrink: 0 }}
        onSubmit={(e) => void handleCreate(e)}
      >
        <input className="ops-input ops-input--sm" placeholder={t('admin.conferences.roomNamePlaceholder')} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
        <input className="ops-input ops-input--sm" placeholder={t('admin.conferences.numberPlaceholder')} value={form.number} onChange={(e) => setForm({ ...form, number: e.target.value })} />
        <input className="ops-input ops-input--sm" placeholder={t('admin.conferences.pinPlaceholder')} value={form.pin} onChange={(e) => setForm({ ...form, pin: e.target.value })} />
        <button type="submit" className="ops-btn ops-btn--sm ops-btn--primary" disabled={creating || !form.name.trim()}>
          {creating ? <Loader2 size={12} className="ops-spin" /> : <Plus size={12} />} {creating ? t('admin.conferences.creatingBtn') : t('admin.conferences.createBtn')}
        </button>
      </form>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', flexShrink: 0 }}>
        <div className="ops-search-box" style={{ flex: '1 1 180px', maxWidth: 280, minWidth: 0 }}>
          <Search size={12} color="var(--text-dim)" />
          <input
            className="ops-bare-input"
            placeholder={t('admin.conferences.searchCountPlaceholder', { count: confs.length })}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <span style={{ fontSize: 11.5, color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
          {filtered.length !== confs.length
            ? t('admin.conferences.totalCount', { shown: filtered.length, total: confs.length })
            : t('admin.conferences.totalRoomsLabel', { count: confs.length })}
        </span>
      </div>

      <div
        ref={tableRef}
        className="rmx-table-wrap"
        style={{ flex: 1, minHeight: 180, overflow: 'auto' }}
        onScroll={isVirtualized ? handleScroll : undefined}
      >
        <table className="rmx-table rmx-grid rmx-table--vrow-44">
          <thead>
            <tr>
              <th>{t('admin.conferences.colNumber')}</th>
              <th>{t('admin.conferences.colRoomName')}</th>
              <th>{t('admin.conferences.colStatus')}</th>
              <th>{t('admin.conferences.colActive')}</th>
              <th style={{ textAlign: 'right' }}>{t('admin.conferences.colActions')}</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={5} style={{ padding: 24, textAlign: 'center', color: 'var(--text-muted)' }}>
                  {confs.length === 0 ? t('admin.conferences.empty') : t('admin.conferences.emptyFiltered')}
                </td>
              </tr>
            ) : (
              <>
                <VirtualSpacerRow height={topSpacerHeight} colSpan={5} rowHeight={rowHeight} />
                {visibleItems.map((c) => (
                  <tr key={c.id}>
                    <td className="ops-mono">{c.number || c.id}</td>
                    <td style={{ fontWeight: 700 }}>{c.name}</td>
                    <td>
                      <span className={`ops-badge ops-badge--${c.active ? 'emerald' : 'sky'}`}>
                        {c.active ? t('admin.conferences.stateOn') : t('admin.conferences.stateOff')}
                      </span>
                    </td>
                    <td className="ops-tabular">{c.onlineCount ?? 0}</td>
                    <td style={{ textAlign: 'right' }}>
                      <button
                        type="button"
                        className="ops-btn ops-btn--xs ops-btn--red-soft"
                        aria-label={t('admin.conferences.deleteAria', { name: c.name || c.id })}
                        onClick={() => setDeleteTarget(c)}
                      >
                        <Trash2 size={11} /> {t('admin.conferences.deleteBtn')}
                      </button>
                    </td>
                  </tr>
                ))}
                <VirtualSpacerRow height={bottomSpacerHeight} colSpan={5} rowHeight={rowHeight} />
              </>
            )}
          </tbody>
        </table>
      </div>

      {deleteTarget && (
        <ConfirmDialog
          title={t('admin.conferences.deleteTitle')}
          message={t('admin.conferences.deleteMsg', { name: deleteTarget.name || deleteTarget.id })}
          confirmLabel={t('admin.conferences.deleteConfirmBtn')}
          danger
          onCancel={() => setDeleteTarget(null)}
          onConfirm={async () => {
            const target = deleteTarget;
            try {
              await opsApi.deleteConference(mcuId, String(target.id));
              setDeleteTarget(null);
              say(t('admin.conferences.deleteSuccess', { name: target.name || target.id }));
              onRefreshData();
            } catch (err) {
              setDeleteTarget(null);
              setError(getErrorMessage(err));
            }
          }}
        />
      )}
    </div>
  );
};

export default ConferencesAdminView;
