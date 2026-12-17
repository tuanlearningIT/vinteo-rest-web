import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, type FC, type FormEvent } from 'react';
import { Download, FileText, Loader2, Pencil, Plus, Save, Search, Trash2, Upload, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { SmartLayoutPicker } from '@/components/SmartLayoutPicker';
import { VirtualSpacerRow } from '@/components/VirtualSpacerRow';
import { ContextMenu, useContextMenu } from '@/components/context-menu';
import { buildTemplateMenuItems } from '@/components/context-menu/contextMenuActions';
import { useListVirtualizer } from '@/hooks';
import { translateMosaic } from '@/i18n';
import { opsApi } from '@/services';
import type { ConferenceSummary, TemplateItem } from '@/types/vinteo';
import { getErrorMessage } from '@/utils/formatters';

export interface TemplatesAdminViewProps {
  mcuId: string;
  confs: ConferenceSummary[];
  onRefreshData: () => void;
  refreshSignal?: number;
}

export const TemplatesAdminView: FC<TemplatesAdminViewProps> = ({ mcuId, confs, onRefreshData, refreshSignal = 0 }) => {
  const { t } = useTranslation();
  const [templates, setTemplates] = useState<TemplateItem[]>([]);
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [error, setError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState({ name: '', conf: '', mosaic: '105', banner: '' });
  const [saving, setSaving] = useState(false);
  const [importing, setImporting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<TemplateItem | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const { menuState, openMenu, closeMenu } = useContextMenu();

  const filtered = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    if (!q) return templates;
    return templates.filter((tpl) => `${tpl.name} ${tpl.conf || ''} ${tpl.banner || ''}`.toLowerCase().includes(q));
  }, [templates, deferredSearch]);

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
    resetKey: deferredSearch,
  });

  const exportJson = (items: TemplateItem[]) => {
    const blob = new Blob([JSON.stringify(items, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vinteo-templates-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const load = useCallback(async () => {
    setError(null);
    try {
      setTemplates(await opsApi.templates());
    } catch (err) {
      setError(getErrorMessage(err, t('admin.templates.loadError')));
    }
  }, [t]);

  const importJson = async (file: File) => {
    if (importing) return;
    setImporting(true);
    setError(null);
    try {
      const parsed = JSON.parse(await file.text());
      const arr: Array<Partial<TemplateItem>> = Array.isArray(parsed) ? parsed : [parsed];
      for (const item of arr) {
        if (!item?.name) continue;
        await opsApi.createTemplate({ ...item, mcu: item.mcu || mcuId });
      }
      onRefreshData();
      await load();
    } catch (err) {
      setError(getErrorMessage(err, t('admin.templates.invalidJsonError')));
    } finally {
      setImporting(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) void load();
    });
    return () => {
      cancelled = true;
    };
  }, [load, refreshSignal]);

  const resetForm = () => {
    setEditingId(null);
    setForm({ name: '', conf: '', mosaic: '105', banner: '' });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving || !form.name.trim()) return;
    setError(null);
    setSaving(true);
    try {
      await opsApi.createTemplate({
        ...(editingId ? { id: editingId } : {}),
        ...form,
        name: form.name.trim(),
        mcu: mcuId,
      });
      resetForm();
      onRefreshData();
      await load();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async (target: TemplateItem) => {
    if (deletingId) return;
    setDeletingId(target.id);
    setError(null);
    try {
      await opsApi.deleteTemplate(target.id);
      if (editingId === target.id) resetForm();
      onRefreshData();
      await load();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, flex: 1, minHeight: 0, overflow: 'hidden' }}>
      {error && <div className="ops-error-box" style={{ flexShrink: 0 }}>{error}</div>}
      <form
        className="ops-subpanel"
        style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 10, flexShrink: 0 }}
        onSubmit={(e) => void handleSubmit(e)}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontWeight: 700, fontSize: 13.5 }}>
            <FileText size={15} color="var(--text-accent)" />
            {editingId ? t('admin.templates.editHeading') : t('admin.templates.createHeading')}
          </div>
          {editingId && (
            <button type="button" className="ops-btn ops-btn--xs ops-btn--ghost" onClick={resetForm}>
              <X size={11} /> {t('admin.templates.cancelEditBtn')}
            </button>
          )}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
          <input className="ops-input ops-input--sm" style={{ minWidth: 0, width: '100%' }} placeholder={t('admin.templates.namePlaceholder')} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
          <select className="ops-select ops-select--sm" aria-label={t('admin.templates.defaultRoomAria')} style={{ minWidth: 0, width: '100%' }} value={form.conf} onChange={(e) => setForm({ ...form, conf: e.target.value })}>
            <option value="">{t('admin.templates.defaultRoomOption')}</option>
            {confs.map((c) => (
              <option key={c.id} value={c.id}>{c.number || c.id} · {c.name}</option>
            ))}
          </select>
          <SmartLayoutPicker
            currentCode={form.mosaic}
            onSelect={(code) => setForm({ ...form, mosaic: code })}
            fullWidth
            size="md"
            prefix={t('admin.templates.layoutPrefix')}
          />
          <input className="ops-input ops-input--sm" style={{ minWidth: 0, width: '100%' }} placeholder={t('admin.templates.bannerPlaceholder')} value={form.banner} onChange={(e) => setForm({ ...form, banner: e.target.value })} />
        </div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
          <div className="ops-search-box" style={{ width: 250 }}>
            <Search size={12} color="var(--text-dim)" />
            <input
              className="ops-bare-input"
              placeholder={t('admin.templates.searchCountPlaceholder', { count: templates.length })}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div style={{ display: 'inline-flex', gap: 6, flexWrap: 'wrap' }}>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              style={{ display: 'none' }}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void importJson(f);
                e.target.value = '';
              }}
            />
            <button type="button" className="ops-btn ops-btn--sm" disabled={importing} onClick={() => fileInputRef.current?.click()}>
              {importing ? <Loader2 size={12} className="ops-spin" /> : <Upload size={12} />} {importing ? t('admin.templates.importingBtn') : t('admin.templates.importJsonBtn')}
            </button>
            <button type="button" className="ops-btn ops-btn--sm" disabled={templates.length === 0} onClick={() => exportJson(templates)}>
              <Download size={12} /> {t('admin.templates.exportJsonBtn')}
            </button>
            <button type="submit" className="ops-btn ops-btn--sm ops-btn--success" disabled={saving || !form.name.trim()}>
              {saving ? <Loader2 size={13} className="ops-spin" /> : editingId ? <Save size={13} /> : <Plus size={13} />}{' '}
              {saving ? t('admin.templates.savingBtn') : editingId ? t('admin.templates.updateBtn') : t('admin.templates.createBtn')}
            </button>
          </div>
        </div>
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
              <th>{t('admin.templates.colName')}</th>
              <th>{t('admin.templates.colRoom')}</th>
              <th>{t('admin.templates.colLayout')}</th>
              <th>{t('admin.templates.colBanner')}</th>
              <th style={{ width: 96, textAlign: 'right' }}>{t('admin.templates.colActions')}</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={5} style={{ padding: '24px 14px', textAlign: 'center', color: 'var(--text-muted)' }}>
                  {templates.length === 0 ? t('admin.templates.empty') : t('admin.templates.emptyFiltered')}
                </td>
              </tr>
            ) : (
              <>
                <VirtualSpacerRow height={topSpacerHeight} colSpan={5} rowHeight={rowHeight} />
                {visibleItems.map((tpl) => (
                  <tr
                    key={tpl.id}
                    onContextMenu={(e) =>
                      openMenu(
                        e,
                        buildTemplateMenuItems(tpl, true, {
                          onApply: () => {
                            if (tpl.conf) void opsApi.start(mcuId, tpl.conf).then(() => onRefreshData());
                          },
                          onExportJson: () => exportJson([tpl]),
                          onImportJson: () => fileInputRef.current?.click(),
                          onEdit: () => {
                            setEditingId(tpl.id);
                            setForm({ name: tpl.name, conf: tpl.conf || '', mosaic: tpl.mosaic || '105', banner: tpl.banner || '' });
                          },
                          onDelete: () => setDeleteTarget(tpl),
                        })
                      )
                    }
                  >
                    <td style={{ fontWeight: 700 }}>{tpl.name}</td>
                    <td className="ops-mono">{tpl.conf || '—'}</td>
                    <td><span className="ops-badge ops-badge--sky">{tpl.mosaic ? translateMosaic(tpl.mosaic) : '—'}</span></td>
                    <td style={{ color: 'var(--text-muted)' }}>{tpl.banner || '—'}</td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <div style={{ display: 'inline-flex', gap: 4 }}>
                        <button
                          type="button"
                          className="ops-btn ops-btn--xs"
                          title={t('admin.templates.editAria', { name: tpl.name })}
                          aria-label={t('admin.templates.editAria', { name: tpl.name })}
                          onClick={() => {
                            setEditingId(tpl.id);
                            setForm({ name: tpl.name, conf: tpl.conf || '', mosaic: tpl.mosaic || '105', banner: tpl.banner || '' });
                          }}
                        >
                          <Pencil size={11} />
                        </button>
                        <button
                          type="button"
                          className="ops-btn ops-btn--xs ops-btn--red-soft"
                          title={t('admin.templates.deleteAria', { name: tpl.name })}
                          aria-label={t('admin.templates.deleteAria', { name: tpl.name })}
                          disabled={deletingId === tpl.id}
                          onClick={() => setDeleteTarget(tpl)}
                        >
                          {deletingId === tpl.id ? <Loader2 size={12} className="ops-spin" /> : <Trash2 size={12} />}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                <VirtualSpacerRow height={bottomSpacerHeight} colSpan={5} rowHeight={rowHeight} />
              </>
            )}
          </tbody>
        </table>
      </div>
      <ContextMenu open={menuState.open} x={menuState.x} y={menuState.y} items={menuState.items} onClose={closeMenu} />

      {deleteTarget && (
        <ConfirmDialog
          title={t('admin.templates.deleteTitle')}
          message={t('admin.templates.deleteMsg', { name: deleteTarget.name })}
          confirmLabel={t('admin.templates.deleteConfirmBtn')}
          danger
          onCancel={() => setDeleteTarget(null)}
          onConfirm={async () => {
            const target = deleteTarget;
            setDeleteTarget(null);
            await handleConfirmDelete(target);
          }}
        />
      )}
    </div>
  );
};

export default TemplatesAdminView;
