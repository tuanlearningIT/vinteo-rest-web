import { useState, type ChangeEvent, type CSSProperties, type FC } from 'react';
import { Palette, RotateCcw, Save, Trash2, Upload } from 'lucide-react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { opsApi } from '@/services';
import { DEFAULT_BRAND_ACCENT, DEFAULT_BRANDING, type BrandingConfig } from '@/types/vinteo';
import { getErrorMessage } from '@/utils/formatters';

export interface BrandingSettingsViewProps {
  branding: BrandingConfig;
  onBrandingChange: (b: BrandingConfig) => void;
  say: (msg: string, level?: 'info' | 'warn' | 'error') => void;
}

export const BrandingSettingsView: FC<BrandingSettingsViewProps> = ({ branding, onBrandingChange, say }) => {
  const [draft, setDraft] = useState<BrandingConfig | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDeleteLogo, setConfirmDeleteLogo] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'info' | 'error'; text: string } | null>(null);

  const form = draft ?? branding;
  const setForm = (next: BrandingConfig) => setDraft(next);
  const colorPickerValue = /^#[0-9a-fA-F]{6}$/.test(form.accent || '') ? form.accent : DEFAULT_BRAND_ACCENT;

  const handleLogoUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 512 * 1024) {
      setNotice({ tone: 'error', text: 'File logo phải nhỏ hơn 512 KB.' });
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      setNotice(null);
      try {
        const b = await opsApi.uploadLogo(String(reader.result));
        setDraft((d) => (d ? { ...d, logoUrl: b.logoUrl } : null));
        onBrandingChange(b);
        say('Đã tải lên logo thương hiệu');
        setNotice({ tone: 'info', text: 'Đã cập nhật logo đơn vị thành công.' });
      } catch (err) {
        setNotice({ tone: 'error', text: getErrorMessage(err, 'Lỗi tải logo') });
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleSave = async () => {
    setSaving(true);
    setNotice(null);
    try {
      const saved = await opsApi.saveBranding(form);
      setDraft(null);
      onBrandingChange(saved);
      say('Đã lưu nhận diện thương hiệu');
      setNotice({ tone: 'info', text: 'Đã lưu nhận diện thương hiệu thành công.' });
    } catch (err) {
      setNotice({ tone: 'error', text: getErrorMessage(err) });
    } finally {
      setSaving(false);
    }
  };

  const handleResetDefaults = async () => {
    setConfirmResetOpen(false);
    setSaving(true);
    setNotice(null);
    try {
      if (branding.logoUrl) {
        await opsApi.deleteLogo().catch(() => undefined);
      }
      const saved = await opsApi.saveBranding({ ...DEFAULT_BRANDING });
      setDraft(null);
      onBrandingChange(saved);
      say('Đã khôi phục nhận diện mặc định');
      setNotice({ tone: 'info', text: 'Đã khôi phục toàn bộ nhận diện thương hiệu về mặc định hệ thống.' });
    } catch (err) {
      setNotice({ tone: 'error', text: getErrorMessage(err) });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="ops-subpanel" style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Palette size={15} color="var(--text-accent)" />
          <strong style={{ fontSize: 13, color: 'var(--text-primary)' }}>
            Nhận diện Thương hiệu Khách hàng (Giao diện Console, Calendar &amp; Login)
          </strong>
        </div>

        <div style={styles.grid}>
          <div style={styles.field}>
            <label style={styles.label}>Tên phần mềm / Hệ thống</label>
            <input
              className="ops-input ops-input--sm"
              value={form.appName || ''}
              onChange={(e) => setForm({ ...form, appName: e.target.value })}
              placeholder={DEFAULT_BRANDING.appName}
            />
          </div>

          <div style={styles.field}>
            <label style={styles.label}>Tên Đơn vị / Khách hàng</label>
            <input
              className="ops-input ops-input--sm"
              value={form.org || ''}
              onChange={(e) => setForm({ ...form, org: e.target.value })}
              placeholder="Trung tâm Điều hành Hội nghị Truyền hình"
            />
          </div>

          <div style={styles.field}>
            <label style={styles.label}>Dòng mô tả phụ</label>
            <input
              className="ops-input ops-input--sm"
              value={form.subtitle || ''}
              onChange={(e) => setForm({ ...form, subtitle: e.target.value })}
              placeholder={DEFAULT_BRANDING.subtitle}
            />
          </div>

          <div style={styles.field}>
            <label style={styles.label}>Màu nhấn chủ đạo (Accent Color)</label>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <input
                type="color"
                aria-label="Chọn màu nhấn chủ đạo"
                value={colorPickerValue}
                onChange={(e) => setForm({ ...form, accent: e.target.value })}
                style={{ width: 38, height: 30, border: '1px solid var(--border-default)', padding: 0, background: 'transparent', cursor: 'pointer' }}
              />
              <input
                className="ops-input ops-input--sm ops-mono"
                aria-label="Mã màu hex"
                style={{ width: 110 }}
                value={form.accent || DEFAULT_BRAND_ACCENT}
                onChange={(e) => setForm({ ...form, accent: e.target.value })}
              />
            </div>
          </div>

          <div style={styles.field}>
            <label style={styles.label}>Logo đơn vị (PNG / SVG / WEBP ≤ 512KB)</label>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              {branding.logoUrl && (
                <img src={branding.logoUrl} alt="Logo" style={styles.previewImg} />
              )}
              <label className="ops-btn ops-btn--sm" style={{ cursor: 'pointer' }}>
                <Upload size={12} /> Chọn Logo
                <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" style={{ display: 'none' }} onChange={handleLogoUpload} />
              </label>
              {branding.logoUrl && (
                <button
                  type="button"
                  className="ops-btn ops-btn--xs ops-btn--danger"
                  onClick={() => setConfirmDeleteLogo(true)}
                  title="Xóa logo tùy chỉnh"
                >
                  <Trash2 size={11} /> Xóa logo
                </button>
              )}
            </div>
          </div>
        </div>

        {notice && (
          <div
            style={{
              padding: '9px 12px',
              fontSize: 12.5,
              backgroundColor: notice.tone === 'error' ? 'var(--badge-red-bg)' : 'var(--badge-emerald-bg)',
              border: `1px solid ${notice.tone === 'error' ? 'var(--badge-red-border)' : 'var(--badge-emerald-border)'}`,
              color: notice.tone === 'error' ? 'var(--badge-red-text)' : 'var(--badge-emerald-text)',
            }}
          >
            {notice.text}
          </div>
        )}

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', paddingTop: 4 }}>
          <button
            type="button"
            className="ops-btn ops-btn--sm"
            disabled={saving}
            onClick={() => setConfirmResetOpen(true)}
            title="Đặt lại tên, màu sắc và logo về mặc định gốc của hệ thống"
          >
            <RotateCcw size={12} /> Khôi phục mặc định
          </button>
          <button
            type="button"
            className="ops-btn ops-btn--sm ops-btn--primary"
            disabled={saving}
            onClick={() => void handleSave()}
          >
            <Save size={13} /> {saving ? 'Đang lưu...' : 'Lưu nhận diện'}
          </button>
        </div>
      </div>

      {confirmResetOpen && (
        <ConfirmDialog
          title="Khôi phục nhận diện mặc định"
          message="Đặt lại toàn bộ Tên hệ thống, Màu nhấn chủ đạo và Logo về giá trị mặc định gốc?"
          confirmLabel="Khôi phục mặc định"
          danger
          onCancel={() => setConfirmResetOpen(false)}
          onConfirm={() => void handleResetDefaults()}
        />
      )}

      {confirmDeleteLogo && (
        <ConfirmDialog
          title="Xóa logo đơn vị"
          message="Xóa logo thương hiệu hiện tại khỏi hệ thống?"
          confirmLabel="Xóa logo"
          danger
          onCancel={() => setConfirmDeleteLogo(false)}
          onConfirm={async () => {
            setConfirmDeleteLogo(false);
            setNotice(null);
            try {
              const b = await opsApi.deleteLogo();
              setDraft((d) => (d ? { ...d, logoUrl: b.logoUrl } : null));
              onBrandingChange(b);
              setNotice({ tone: 'info', text: 'Đã xóa logo đơn vị.' });
            } catch (err) {
              setNotice({ tone: 'error', text: getErrorMessage(err) });
            }
          }}
        />
      )}
    </div>
  );
};

export default BrandingSettingsView;

const styles: Record<string, CSSProperties> = {
  grid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
    gap: '14px 18px',
  },
  field: {
    display: 'flex',
    flexDirection: 'column',
    gap: 6,
    minWidth: 0,
  },
  label: {
    fontSize: 12,
    fontWeight: 600,
    color: 'var(--text-secondary)',
  },
  previewImg: {
    width: 34,
    height: 34,
    objectFit: 'contain',
    border: '1px solid var(--border-subtle)',
    padding: 2,
    backgroundColor: 'var(--surface-panel)',
  },
};
