import { useEffect, useRef, useState, type FC, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { Loader2, Plus, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Z_INDEX } from '@/styles/zIndex';
import { isTopmostModal } from '@/utils/modalStack';

export interface PromptDialogProps {
  title: string;
  label: string;
  placeholder?: string;
  initialValue?: string;
  submitLabel?: string;
  onSubmit: (value: string) => void | Promise<void>;
  onCancel: () => void;
}

export const PromptDialog: FC<PromptDialogProps> = ({
  title,
  label,
  placeholder = '',
  initialValue = '',
  submitLabel,
  onSubmit,
  onCancel,
}) => {
  const { t } = useTranslation();
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const [val, setVal] = useState(initialValue);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy && isTopmostModal(overlayRef.current)) {
        e.preventDefault();
        onCancel();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, onCancel]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const trimmed = val.trim();
    if (!trimmed) return;
    setBusy(true);
    try {
      await onSubmit(trimmed);
    } finally {
      setBusy(false);
    }
  };

  const dialog = (
    <div
      ref={overlayRef}
      className="ops-modal-overlay"
      data-blocking-modal="true"
      data-no-window-drag="true"
      style={{ zIndex: Z_INDEX.dialog }}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="ops-panel rmx-modal-window" style={{ width: 400, maxWidth: '94vw' }} onClick={(e) => e.stopPropagation()}>
        <div className="rmx-pane-header rmx-modal-header">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <Plus size={13} color="var(--icon-emerald)" />
            {title}
          </span>
          <button type="button" className="ops-btn ops-btn--xs ops-btn--ghost" onClick={onCancel} aria-label={t('common.close')}>
            <X size={13} />
          </button>
        </div>
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
          <div className="rmx-modal-body" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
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
          </div>
          <div className="rmx-modal-footer" style={{ justifyContent: 'flex-end', gap: 8 }}>
            <button type="button" className="ops-btn ops-btn--sm" disabled={busy} onClick={onCancel}>
              {t('common.cancel')}
            </button>
            <button type="submit" className="ops-btn ops-btn--sm ops-btn--primary" disabled={busy || !val.trim()}>
              {busy && <Loader2 size={12} className="ops-spin" />}
              {submitLabel ?? t('common.create')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(dialog, document.body) : dialog;
};
