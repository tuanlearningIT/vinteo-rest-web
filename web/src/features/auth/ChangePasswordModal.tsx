import { useEffect, useState, type FC, type FormEvent } from 'react';
import { KeyRound, X } from 'lucide-react';
import { opsApi } from '@/services';
import { getErrorMessage } from '@/utils/formatters';

export interface ChangePasswordModalProps {
  onClose: () => void;
  onSuccess?: (msg: string) => void;
}

export const ChangePasswordModal: FC<ChangePasswordModalProps> = ({ onClose, onSuccess }) => {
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
    if (newPassword.length < 6) return setError('Mật khẩu mới phải có ít nhất 6 ký tự');
    if (newPassword === currentPassword) return setError('Mật khẩu mới phải khác mật khẩu hiện tại');
    if (newPassword !== confirm) return setError('Xác nhận mật khẩu không khớp');
    setBusy(true);
    setError(null);
    try {
      await opsApi.changePassword(currentPassword, newPassword);
      onSuccess?.('Đã đổi mật khẩu thành công');
      onClose();
    } catch (err) {
      setError(getErrorMessage(err, 'Không đổi được mật khẩu'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="ops-modal-overlay" role="dialog" aria-modal="true" aria-label="Đổi mật khẩu" onClick={onClose}>
      <div className="ops-panel" style={{ width: 380, maxWidth: '94vw', overflow: 'hidden' }} onClick={(e) => e.stopPropagation()}>
        <div className="rmx-pane-header" style={{ height: 36, padding: '0 12px' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <KeyRound size={14} /> Đổi mật khẩu
          </span>
          <button type="button" className="ops-btn ops-btn--xs ops-btn--ghost" onClick={onClose} aria-label="Đóng">
            <X size={14} />
          </button>
        </div>
        <form onSubmit={(e) => void submit(e)} style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 600 }}>
            Mật khẩu hiện tại
            <input className="ops-input" type="password" autoComplete="current-password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} required autoFocus />
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 600 }}>
            Mật khẩu mới (≥ 6 ký tự)
            <input className="ops-input" type="password" autoComplete="new-password" minLength={6} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} required />
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 600 }}>
            Xác nhận mật khẩu mới
            <input className="ops-input" type="password" autoComplete="new-password" minLength={6} value={confirm} onChange={(e) => setConfirm(e.target.value)} required />
          </label>
          {error && <div className="ops-error-box">{error}</div>}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
            <button type="button" className="ops-btn ops-btn--sm" onClick={onClose}>Hủy</button>
            <button type="submit" className="ops-btn ops-btn--sm ops-btn--primary" disabled={busy}>
              {busy ? 'Đang lưu...' : 'Cập nhật mật khẩu'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
