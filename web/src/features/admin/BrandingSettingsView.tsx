import { useState, type ChangeEvent, type FC } from 'react';
import { ImagePlus, Palette, RotateCcw, Save, Trash2, Upload } from 'lucide-react';
import { useTranslation } from 'react-i18next';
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
  const { t } = useTranslation();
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
      setNotice({ tone: 'error', text: t('admin.branding.logoInvalidFormat') });
      return;
    }
    if (file.size > 512 * 1024) {
      setNotice({ tone: 'error', text: t('admin.branding.logoTooLarge') });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setPendingLogo({ kind: 'upload', dataUrl: String(reader.result), name: file.name });
      setNotice({
        tone: 'warn',
        text: t('admin.branding.logoSelectedNotice', { name: file.name }),
      });
    };
    reader.readAsDataURL(file);
  };

  const handleBackgroundSelect = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.type && !ALLOWED_BG_MIMES.has(file.type)) {
      setNotice({ tone: 'error', text: t('admin.branding.bgInvalidFormat') });
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setNotice({ tone: 'error', text: t('admin.branding.bgTooLarge') });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setPendingBg({ kind: 'upload', dataUrl: String(reader.result), name: file.name });
      setNotice({
        tone: 'warn',
        text: t('admin.branding.bgSelectedNotice', { name: file.name }),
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
    setNotice({ tone: 'warn', text: t('admin.branding.logoStageDeleteNotice') });
  };

  const handleStageDeleteBg = () => {
    if (pendingBg?.kind === 'upload' && !branding.backgroundUrl) {
      setPendingBg(null);
      setNotice(null);
      return;
    }
    setPendingBg({ kind: 'delete' });
    setNotice({ tone: 'warn', text: t('admin.branding.bgStageDeleteNotice') });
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
      say(t('admin.branding.savedToast'));
      setNotice({ tone: 'info', text: t('admin.branding.savedNotice') });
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
      say(t('admin.branding.resetToast'));
      setNotice({ tone: 'info', text: t('admin.branding.resetNotice') });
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
          <Palette size={15} color="var(--icon-indigo)" />
          <strong style={{ fontSize: 13, color: 'var(--text-primary)' }}>
            {t('admin.branding.sectionTitle')}
          </strong>
        </div>

        <div className="grid grid-cols-[repeat(auto-fit,minmax(240px,1fr))] gap-x-[18px] gap-y-[14px]">
          <div className="flex flex-col gap-1.5 min-w-0">
            <label className="text-xs font-semibold text-[var(--text-secondary)]">{t('admin.branding.appNameLabel')}</label>
            <input
              className="ops-input ops-input--sm"
              value={form.appName || ''}
              onChange={(e) => setForm({ ...form, appName: e.target.value })}
              placeholder={t('app.defaultName')}
            />
          </div>

          <div className="flex flex-col gap-1.5 min-w-0">
            <label className="text-xs font-semibold text-[var(--text-secondary)]">{t('admin.branding.orgLabel')}</label>
            <input
              className="ops-input ops-input--sm"
              value={form.org || ''}
              onChange={(e) => setForm({ ...form, org: e.target.value })}
              placeholder={t('admin.branding.orgPlaceholder')}
            />
          </div>

          <div className="flex flex-col gap-1.5 min-w-0">
            <label className="text-xs font-semibold text-[var(--text-secondary)]">{t('admin.branding.subtitleLabel')}</label>
            <input
              className="ops-input ops-input--sm"
              value={form.subtitle || ''}
              onChange={(e) => setForm({ ...form, subtitle: e.target.value })}
              placeholder={t('app.defaultSubtitle')}
            />
          </div>

          <div className="flex flex-col gap-1.5 min-w-0">
            <label className="text-xs font-semibold text-[var(--text-secondary)]">{t('admin.branding.accentLabel')}</label>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <input
                type="color"
                aria-label={t('admin.branding.accentPickerAria')}
                value={colorPickerValue}
                onChange={(e) => setForm({ ...form, accent: e.target.value })}
                style={{ width: 38, height: 30, border: '1px solid var(--border-default)', padding: 0, background: 'transparent', cursor: 'pointer' }}
              />
              <input
                className="ops-input ops-input--sm ops-mono"
                aria-label={t('admin.branding.accentHexAria')}
                style={{ width: 110 }}
                value={form.accent || DEFAULT_BRAND_ACCENT}
                onChange={(e) => setForm({ ...form, accent: e.target.value })}
              />
            </div>
          </div>

          <div className="flex flex-col gap-1.5 min-w-0">
            <label className="text-xs font-semibold text-[var(--text-secondary)]">{t('admin.branding.logoLabel')}</label>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              {previewLogoUrl && (
                <img
                  src={previewLogoUrl}
                  alt={t('admin.branding.logoAlt')}
                  className="w-[34px] h-[34px] object-contain border border-[var(--border-subtle)] p-0.5 bg-[var(--surface-panel)]"
                />
              )}
              <label className="ops-btn ops-btn--sm" style={{ cursor: 'pointer' }}>
                <Upload size={12} color="var(--icon-indigo)" /> {t('admin.branding.chooseLogoBtn')}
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
                  title={t('admin.branding.deleteLogoTitle')}
                >
                  <Trash2 size={11} /> {t('admin.branding.deleteLogoBtn')}
                </button>
              )}
              {pendingLogo?.kind === 'upload' && (
                <span className="text-[10.5px] font-semibold text-[var(--badge-amber-text)] bg-[var(--badge-amber-bg)] border border-[var(--badge-amber-border)] px-1.5 py-px rounded-[2px]">
                  {t('admin.branding.pendingUploadTag')}
                </span>
              )}
              {pendingLogo?.kind === 'delete' && (
                <span className="text-[10.5px] font-semibold text-[var(--badge-amber-text)] bg-[var(--badge-amber-bg)] border border-[var(--badge-amber-border)] px-1.5 py-px rounded-[2px]">
                  {t('admin.branding.pendingDeleteTag')}
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-col gap-1.5 min-w-0">
            <label className="text-xs font-semibold text-[var(--text-secondary)]">{t('admin.branding.bgLabel')}</label>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              {previewBgUrl && (
                <img
                  src={previewBgUrl}
                  alt={t('admin.branding.bgAlt')}
                  className="w-16 h-9 object-cover border border-[var(--border-subtle)] bg-[var(--surface-panel)]"
                />
              )}
              <label className="ops-btn ops-btn--sm" style={{ cursor: 'pointer' }}>
                <ImagePlus size={12} color="var(--icon-teal)" /> {t('admin.branding.chooseBgBtn')}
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
                  title={t('admin.branding.deleteBgTitle')}
                >
                  <Trash2 size={11} /> {t('admin.branding.deleteBgBtn')}
                </button>
              )}
              {pendingBg?.kind === 'upload' && (
                <span className="text-[10.5px] font-semibold text-[var(--badge-amber-text)] bg-[var(--badge-amber-bg)] border border-[var(--badge-amber-border)] px-1.5 py-px rounded-[2px]">
                  {t('admin.branding.pendingUploadTag')}
                </span>
              )}
              {pendingBg?.kind === 'delete' && (
                <span className="text-[10.5px] font-semibold text-[var(--badge-amber-text)] bg-[var(--badge-amber-bg)] border border-[var(--badge-amber-border)] px-1.5 py-px rounded-[2px]">
                  {t('admin.branding.pendingDeleteTag')}
                </span>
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
            title={t('admin.branding.resetTitle')}
          >
            <RotateCcw size={12} color="var(--icon-orange)" /> {t('admin.branding.resetBtn')}
          </button>
          <button
            type="button"
            className="ops-btn ops-btn--sm ops-btn--primary"
            disabled={saving}
            onClick={() => void handleSave()}
          >
            <Save size={13} /> {saving ? t('admin.branding.savingBtn') : hasUnsavedAssets ? t('admin.branding.savePendingBtn') : t('admin.branding.saveBtn')}
          </button>
        </div>
      </div>

      {confirmResetOpen && (
        <ConfirmDialog
          title={t('admin.branding.resetConfirmTitle')}
          message={t('admin.branding.resetConfirmMsg')}
          confirmLabel={t('admin.branding.resetConfirmBtn')}
          danger
          onCancel={() => setConfirmResetOpen(false)}
          onConfirm={() => void handleResetDefaults()}
        />
      )}
    </div>
  );
};

export default BrandingSettingsView;
