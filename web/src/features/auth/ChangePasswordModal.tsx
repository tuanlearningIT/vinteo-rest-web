import { useEffect, useState, type FC, type FormEvent } from 'react';
import { KeyRound } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { RmxModal } from '@/components/RmxModal';
import { opsApi } from '@/services';
import { getErrorMessage } from '@/utils/formatters';

export interface ChangePasswordModalProps {
  onClose: () => void;
  onSuccess?: (msg: string) => void;
}

export const ChangePasswordModal: FC<ChangePasswordModalProps> = ({ onClose, onSuccess }) => {
  const { t } = useTranslation();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 6) return setError(t('auth.passwordTooShort'));
    if (newPassword === currentPassword) return setError(t('auth.passwordMustDiffer'));
    if (newPassword !== confirm) return setError(t('auth.passwordMismatch'));
    setBusy(true);
    setError(null);
    try {
      await opsApi.changePassword(currentPassword, newPassword);
      onSuccess?.(t('auth.passwordChanged'));
      onClose();
    } catch (err) {
      setError(getErrorMessage(err, t('auth.passwordChangeFailed')));
    } finally {
      setBusy(false);
    }
  };

  return (
    <RmxModal
      title={
        <>
          <KeyRound size={14} color="var(--icon-amber)" /> {t('auth.changePasswordTitle')}
        </>
      }
      ariaLabel={t('auth.changePasswordTitle')}
      width={380}
      onClose={onClose}
      rawContent
    >
      <form onSubmit={(e) => void submit(e)} style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
          <div className="rmx-modal-body" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 600 }}>
            {t('auth.currentPassword')}
            <input className="ops-input" type="password" autoComplete="current-password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} required autoFocus />
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 600 }}>
            {t('auth.newPassword')}
            <input className="ops-input" type="password" autoComplete="new-password" minLength={6} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} required />
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 600 }}>
            {t('auth.confirmNewPassword')}
            <input className="ops-input" type="password" autoComplete="new-password" minLength={6} value={confirm} onChange={(e) => setConfirm(e.target.value)} required />
          </label>
          {error && <div className="ops-error-box">{error}</div>}
          </div>
          <div className="rmx-modal-footer" style={{ justifyContent: 'flex-end', gap: 8 }}>
            <button type="button" className="ops-btn ops-btn--sm" onClick={onClose}>{t('common.cancel')}</button>
            <button type="submit" className="ops-btn ops-btn--sm ops-btn--primary" disabled={busy}>
              {busy ? t('common.saving') : t('auth.updatePassword')}
            </button>
          </div>
        </form>
    </RmxModal>
  );
};
