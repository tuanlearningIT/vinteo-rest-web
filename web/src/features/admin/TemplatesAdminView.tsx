import { useCallback, useEffect, useRef, useState, type FC, type FormEvent } from 'react';
import { Download, FileText, Loader2, Plus, Trash2, Upload } from 'lucide-react';
import { SmartLayoutPicker } from '@/components/SmartLayoutPicker';
import { ContextMenu, useContextMenu } from '@/components/context-menu';
import { buildTemplateMenuItems } from '@/components/context-menu/contextMenuActions';
import { opsApi } from '@/services';
import { MOSAICS, type ConferenceSummary, type TemplateItem } from '@/types/vinteo';
import { getErrorMessage } from '@/utils/formatters';

export interface TemplatesAdminViewProps {
  mcuId: string;
  confs: ConferenceSummary[];
  onRefreshData: () => void;
  refreshSignal?: number;
}

export const TemplatesAdminView: FC<TemplatesAdminViewProps> = ({ mcuId, confs, onRefreshData, refreshSignal = 0 }) => {
  const [templates, setTemplates] = useState<TemplateItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({ name: '', conf: '', mosaic: '105', banner: '' });
  const [saving, setSaving] = useState(false);
  const [importing, setImporting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const { menuState, openMenu, closeMenu } = useContextMenu();

  const exportJson = (items: TemplateItem[]) => {
    const blob = new Blob([JSON.stringify(items, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vinteo-templates-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const importJson = async (file: File) => {
    if (importing) return;
    setImporting(true);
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
      setError(getErrorMessage(err, 'Tệp JSON mẫu cuộc họp không hợp lệ'));
    } finally {
      setImporting(false);
    }
  };

  const load = useCallback(async () => {
    setError(null);
    try {
      setTemplates(await opsApi.templates());
    } catch (err) {
      setError(getErrorMessage(err, 'Không tải được mẫu cuộc họp'));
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

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving || !form.name.trim()) return;
    setError(null);
    setSaving(true);
    try {
      await opsApi.createTemplate({ ...form, name: form.name.trim(), mcu: mcuId });
      setForm({ name: '', conf: '', mosaic: '105', banner: '' });
      onRefreshData();
      await load();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14, flex: 1, minHeight: 0 }}>
      {error && <div className="ops-error-box">{error}</div>}
      <form
        className="ops-subpanel"
        style={{ padding: '16px 18px', display: 'flex', flexDirection: 'column', gap: 12 }}
        onSubmit={(e) => void handleSubmit(e)}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontWeight: 700, fontSize: 13.5 }}>
          <FileText size={15} color="var(--text-accent)" />
          Tạo Mẫu cuộc họp Dùng chung
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
          <input className="ops-input ops-input--sm" style={{ minWidth: 0, width: '100%' }} placeholder="Tên mẫu cuộc họp" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
          <select className="ops-select ops-select--sm" style={{ minWidth: 0, width: '100%' }} value={form.conf} onChange={(e) => setForm({ ...form, conf: e.target.value })}>
            <option value="">-- Phòng mặc định --</option>
            {confs.map((c) => (
              <option key={c.id} value={c.id}>{c.number || c.id} · {c.name}</option>
            ))}
          </select>
          <SmartLayoutPicker
            currentCode={form.mosaic}
            onSelect={(code) => setForm({ ...form, mosaic: code })}
            fullWidth
            size="md"
            prefix="Bố cục:"
          />
          <input className="ops-input ops-input--sm" style={{ minWidth: 0, width: '100%' }} placeholder="Banner (tuỳ chọn)" value={form.banner} onChange={(e) => setForm({ ...form, banner: e.target.value })} />
        </div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 12, flexWrap: 'wrap' }}>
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
              {importing ? <Loader2 size={12} className="ops-spin" /> : <Upload size={12} />} {importing ? 'Đang nhập...' : 'Nhập JSON'}
            </button>
            <button type="button" className="ops-btn ops-btn--sm" disabled={templates.length === 0} onClick={() => exportJson(templates)}>
              <Download size={12} /> Xuất JSON
            </button>
            <button type="submit" className="ops-btn ops-btn--sm ops-btn--success" disabled={saving || !form.name.trim()}>
              {saving ? <Loader2 size={13} className="ops-spin" /> : <Plus size={13} />} {saving ? 'Đang lưu...' : 'Lưu mẫu cuộc họp'}
            </button>
          </div>
        </div>
      </form>

      <div className="rmx-table-wrap" style={{ flex: 1, minHeight: 180, overflow: 'auto' }}>
        <table className="rmx-table rmx-grid">
          <thead>
            <tr>
              <th>Tên mẫu</th>
              <th>Phòng mặc định</th>
              <th>Bố cục</th>
              <th>Banner</th>
              <th style={{ textAlign: 'right' }}>Xóa</th>
            </tr>
          </thead>
          <tbody>
            {templates.length === 0 ? (
              <tr>
                <td colSpan={5} style={{ padding: '24px 14px', textAlign: 'center', color: 'var(--text-muted)' }}>
                  Chưa có mẫu cuộc họp nào.
                </td>
              </tr>
            ) : (
              templates.map((t) => (
                <tr
                  key={t.id}
                  onContextMenu={(e) =>
                    openMenu(
                      e,
                      buildTemplateMenuItems(t, true, {
                        onApply: () => {
                          if (t.conf) void opsApi.start(mcuId, t.conf).then(() => onRefreshData());
                        },
                        onExportJson: () => exportJson([t]),
                        onImportJson: () => fileInputRef.current?.click(),
                        onEdit: () => setForm({ name: t.name, conf: t.conf || '', mosaic: t.mosaic || '105', banner: t.banner || '' }),
                        onDelete: () =>
                          void opsApi.deleteTemplate(t.id).then(() => {
                            onRefreshData();
                            return load();
                          }),
                      })
                    )
                  }
                >
                  <td style={{ fontWeight: 700 }}>{t.name}</td>
                  <td className="ops-mono">{t.conf || '—'}</td>
                  <td><span className="ops-badge ops-badge--sky">{t.mosaic ? MOSAICS[t.mosaic]?.label || t.mosaic : '—'}</span></td>
                  <td style={{ color: 'var(--text-muted)' }}>{t.banner || '—'}</td>
                  <td style={{ textAlign: 'right' }}>
                    <button
                      type="button"
                      className="ops-btn ops-btn--xs ops-btn--red-soft"
                      style={{ height: 28, padding: '0 8px' }}
                      disabled={deletingId === t.id}
                      onClick={async () => {
                        if (deletingId) return;
                        setDeletingId(t.id);
                        try {
                          await opsApi.deleteTemplate(t.id);
                          onRefreshData();
                          await load();
                        } catch (err) {
                          setError(getErrorMessage(err));
                        } finally {
                          setDeletingId(null);
                        }
                      }}
                    >
                      {deletingId === t.id ? <Loader2 size={12} className="ops-spin" /> : <Trash2 size={12} />}
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <ContextMenu open={menuState.open} x={menuState.x} y={menuState.y} items={menuState.items} onClose={closeMenu} />
    </div>
  );
};

export default TemplatesAdminView;
