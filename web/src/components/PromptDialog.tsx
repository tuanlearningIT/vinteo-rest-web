import { useEffect, useState, type FC, type FormEvent } from 'react';
import { Plus, X } from 'lucide-react';
import { Z_INDEX } from '@/styles/zIndex';

export interface PromptDialogProps {
  title: string;
  label: string;
  placeholder?: string;
  initialValue?: string;
  submitLabel?: string;
  onSubmit: (value: string) => void;
  onCancel: () => void;
}

export const PromptDialog: FC<PromptDialogProps> = ({
  title,
  label,
  placeholder = '',
  initialValue = '',
  submitLabel = 'Tạo mới',
  onSubmit,
  onCancel,
}) => {
  const [val, setVal] = useState(initialValue);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCancel]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = val.trim();
    if (!trimmed) return;
    onSubmit(trimmed);
  };

  return (
    <div
      className="ops-modal-overlay"
      style={{ zIndex: Z_INDEX.dialog }}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onCancel}
    >
      <div className="ops-panel" style={{ width: 400, maxWidth: '94vw', overflow: 'hidden' }} onClick={(e) => e.stopPropagation()}>
        <div className="rmx-pane-header" style={{ height: 34, padding: '0 12px' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <Plus size={13} color="var(--text-accent)" />
            {title}
          </span>
          <button type="button" className="ops-btn ops-btn--xs ops-btn--ghost" onClick={onCancel} aria-label="Đóng">
            <X size={13} />
          </button>
        </div>
        <form onSubmit={handleSubmit} style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 12, fontWeight: 600 }}>
            {label}
            <input
              className="ops-input"
              placeholder={placeholder}
              value={val}
              onChange={(e) => setVal(e.target.value)}
              autoFocus
              required
            />
          </label>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 2 }}>
            <button type="button" className="ops-btn ops-btn--sm" onClick={onCancel}>
              Hủy
            </button>
            <button type="submit" className="ops-btn ops-btn--sm ops-btn--primary" disabled={!val.trim()}>
              {submitLabel}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
