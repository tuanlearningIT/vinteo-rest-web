import { useState, type ChangeEvent, type CSSProperties, type FC } from 'react';
import { ImagePlus, Palette, RotateCcw, Save, Trash2, Upload } from 'lucide-react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { opsApi } from '@/services';
import { DEFAULT_BRAND_ACCENT, DEFAULT_BRANDING, type BrandingConfig } from '@/types/vinteo';
import { getErrorMessage } from '@/utils/formatters';

export interface BrandingSettingsViewProps {
  branding: BrandingConfig;
  onBrandingChange: (b: BrandingConfig) => void;
  say: (msg: string, level?: 'info' | 'warn' | 'error') => void;
}

type PendingAsset = { kind: 'upload'; dataUrl: string; name: string } | { kind: 'delete' } | null;

const ALLOWED_BG_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const ALLOWED_LOGO_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml']);

export const BrandingSettingsView: FC<BrandingSettingsViewProps> = ({ branding, onBrandingChange, say }) => {
  const [draft, setDraft] = useState<BrandingConfig | null>(null);
  const [pendingLogo, setPendingLogo] = useState<PendingAsset>(null);
  const [pendingBg, setPendingBg] = useState<PendingAsset>(null);
  const [saving, setSaving] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'info' | 'warn' | 'error'; text: string } | null>(null);

  const form = draft ?? branding;
  const setForm = (next: BrandingConfig) => setDraft(next);
  const colorPickerValue = /^#[0-9a-fA-F]{6}$/.test(form.accent || '') ? form.accent : DEFAULT_BRAND_ACCENT;

  const previewLogoUrl =
    pendingLogo?.kind === 'upload'
      ? pendingLogo.dataUrl
      : pendingLogo?.kind === 'delete'
        ? ''
        : branding.logoUrl || '';

  const previewBgUrl =
    pendingBg?.kind === 'upload'
      ? pendingBg.dataUrl
      : pendingBg?.kind === 'delete'
        ? ''
        : branding.backgroundUrl || '';

  const hasUnsavedAssets = pendingLogo !== null || pendingBg !== null;

  const handleLogoSelect = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.type && !ALLOWED_LOGO_MIMES.has(file.type)) {
      setNotice({ tone: 'error', text: 'Logo chỉ hỗ trợ định dạng PNG, JPG, WEBP hoặc SVG.' });
      return;
    }
    if (file.size > 512 * 1024) {
      setNotice({ tone: 'error', text: 'File logo phải nhỏ hơn 512 KB.' });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setPendingLogo({ kind: 'upload', dataUrl: String(reader.result), name: file.name });
      setNotice({
        tone: 'warn',
        text: `Đã chọn logo "${file.name}". Bấm "Lưu nhận diện" để áp dụng cấu hình.`,
      });
    };
    reader.readAsDataURL(file);
  };

  const handleBackgroundSelect = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.type && !ALLOWED_BG_MIMES.has(file.type)) {
      setNotice({ tone: 'error', text: 'Hình nền chỉ hỗ trợ định dạng JPG, PNG hoặc WEBP.' });
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setNotice({ tone: 'error', text: 'File hình nền phải nhỏ hơn hoặc bằng 2 MB.' });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setPendingBg({ kind: 'upload', dataUrl: String(reader.result), name: file.name });
      setNotice({
        tone: 'warn',
        text: `Đã chọn hình nền "${file.name}". Bấm "Lưu nhận diện" để áp dụng cấu hình.`,
      });
    };
    reader.readAsDataURL(file);
  };

  const handleStageDeleteLogo = () => {
    if (pendingLogo?.kind === 'upload' && !branding.logoUrl) {
      setPendingLogo(null);
      setNotice(null);
      return;
    }
    setPendingLogo({ kind: 'delete' });
    setNotice({ tone: 'warn', text: 'Logo sẽ bị xóa sau khi bấm "Lưu nhận diện".' });
  };

  const handleStageDeleteBg = () => {
    if (pendingBg?.kind === 'upload' && !branding.backgroundUrl) {
      setPendingBg(null);
      setNotice(null);
      return;
    }
    setPendingBg({ kind: 'delete' });
    setNotice({ tone: 'warn', text: 'Hình nền sẽ bị xóa sau khi bấm "Lưu nhận diện".' });
  };

  const handleSave = async () => {
    setSaving(true);
    setNotice(null);
    try {
      let latestLogoUrl = branding.logoUrl || '';
      let latestBgUrl = branding.backgroundUrl || '';

      if (pendingLogo?.kind === 'upload') {
        const uploaded = await opsApi.uploadLogo(pendingLogo.dataUrl);
        latestLogoUrl = uploaded.logoUrl || '';
      } else if (pendingLogo?.kind === 'delete') {
        const removed = await opsApi.deleteLogo();
        latestLogoUrl = removed.logoUrl || '';
      }

      if (pendingBg?.kind === 'upload') {
        const uploaded = await opsApi.uploadBackground(pendingBg.dataUrl);
        latestBgUrl = uploaded.backgroundUrl || '';
      } else if (pendingBg?.kind === 'delete') {
        const removed = await opsApi.deleteBackground();
        latestBgUrl = removed.backgroundUrl || '';
      }

      const saved = await opsApi.saveBranding({
        ...form,
        logoUrl: latestLogoUrl,
        backgroundUrl: latestBgUrl,
      });

      setDraft(null);
      setPendingLogo(null);
      setPendingBg(null);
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
      if (branding.backgroundUrl) {
        await opsApi.deleteBackground().catch(() => undefined);
      }
      const saved = await opsApi.saveBranding({ ...DEFAULT_BRANDING });
      setDraft(null);
      setPendingLogo(null);
      setPendingBg(null);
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
              {previewLogoUrl && (
                <img src={previewLogoUrl} alt="Logo" style={styles.previewImg} />
              )}
              <label className="ops-btn ops-btn--sm" style={{ cursor: 'pointer' }}>
                <Upload size={12} /> Chọn Logo
                <input
                  type="file"
                  data-testid="branding-logo-input"
                  accept="image/png,image/jpeg,image/webp,image/svg+xml"
                  style={{ display: 'none' }}
                  onChange={handleLogoSelect}
                />
              </label>
              {previewLogoUrl && (
                <button
                  type="button"
                  className="ops-btn ops-btn--xs ops-btn--danger"
                  onClick={handleStageDeleteLogo}
                  title="Đánh dấu xóa logo (áp dụng khi Lưu nhận diện)"
                >
                  <Trash2 size={11} /> Xóa logo
                </button>
              )}
              {pendingLogo?.kind === 'upload' && (
                <span style={styles.pendingTag}>Chưa lưu</span>
              )}
              {pendingLogo?.kind === 'delete' && (
                <span style={styles.pendingTag}>Sẽ xóa khi lưu</span>
              )}
            </div>
          </div>

          <div style={styles.field}>
            <label style={styles.label}>Hình nền cuộc họp &amp; đăng nhập (JPG / PNG / WEBP ≤ 2MB)</label>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              {previewBgUrl && (
                <img src={previewBgUrl} alt="Hình nền" style={styles.previewBgImg} />
              )}
              <label className="ops-btn ops-btn--sm" style={{ cursor: 'pointer' }}>
                <ImagePlus size={12} /> Chọn Hình nền
                <input
                  type="file"
                  data-testid="branding-bg-input"
                  accept="image/jpeg,image/png,image/webp"
                  style={{ display: 'none' }}
                  onChange={handleBackgroundSelect}
                />
              </label>
              {previewBgUrl && (
                <button
                  type="button"
                  className="ops-btn ops-btn--xs ops-btn--danger"
                  onClick={handleStageDeleteBg}
                  title="Đánh dấu xóa hình nền (áp dụng khi Lưu nhận diện)"
                >
                  <Trash2 size={11} /> Xóa hình nền
                </button>
              )}
              {pendingBg?.kind === 'upload' && (
                <span style={styles.pendingTag}>Chưa lưu</span>
              )}
              {pendingBg?.kind === 'delete' && (
                <span style={styles.pendingTag}>Sẽ xóa khi lưu</span>
              )}
            </div>
          </div>
        </div>

        {notice && (
          <div
            style={{
              padding: '9px 12px',
              fontSize: 12.5,
              backgroundColor:
                notice.tone === 'error'
                  ? 'var(--badge-red-bg)'
                  : notice.tone === 'warn'
                    ? 'var(--badge-amber-bg)'
                    : 'var(--badge-emerald-bg)',
              border: `1px solid ${
                notice.tone === 'error'
                  ? 'var(--badge-red-border)'
                  : notice.tone === 'warn'
                    ? 'var(--badge-amber-border)'
                    : 'var(--badge-emerald-border)'
              }`,
              color:
                notice.tone === 'error'
                  ? 'var(--badge-red-text)'
                  : notice.tone === 'warn'
                    ? 'var(--badge-amber-text)'
                    : 'var(--badge-emerald-text)',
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
            title="Đặt lại tên, màu sắc, logo và hình nền về mặc định gốc của hệ thống"
          >
            <RotateCcw size={12} /> Khôi phục mặc định
          </button>
          <button
            type="button"
            className="ops-btn ops-btn--sm ops-btn--primary"
            disabled={saving}
            onClick={() => void handleSave()}
          >
            <Save size={13} /> {saving ? 'Đang lưu...' : hasUnsavedAssets ? 'Lưu nhận diện *' : 'Lưu nhận diện'}
          </button>
        </div>
      </div>

      {confirmResetOpen && (
        <ConfirmDialog
          title="Khôi phục nhận diện mặc định"
          message="Đặt lại toàn bộ Tên hệ thống, Màu nhấn chủ đạo, Logo và Hình nền về giá trị mặc định gốc?"
          confirmLabel="Khôi phục mặc định"
          danger
          onCancel={() => setConfirmResetOpen(false)}
          onConfirm={() => void handleResetDefaults()}
        />
      )}
    </div>
  );
};

export default BrandingSettingsView;

const styles: Record<string, CSSProperties> = {
  grid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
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
  previewBgImg: {
    width: 64,
    height: 36,
    objectFit: 'cover',
    border: '1px solid var(--border-subtle)',
    backgroundColor: 'var(--surface-panel)',
  },
  pendingTag: {
    fontSize: 10.5,
    fontWeight: 600,
    color: 'var(--badge-amber-text)',
    backgroundColor: 'var(--badge-amber-bg)',
    border: '1px solid var(--badge-amber-border)',
    padding: '1px 6px',
    borderRadius: 2,
  },
};
