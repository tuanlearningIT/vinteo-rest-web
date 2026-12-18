import { useEffect, useRef, useState, type FC } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Loader2, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Z_INDEX } from '@/styles/zIndex';
import { isTopmostModal } from '@/utils/modalStack';

export interface ConfirmDialogProps {
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
}

export const ConfirmDialog: FC<ConfirmDialogProps> = ({
  title,
  message,
  confirmLabel,
  danger = true,
  onConfirm,
  onCancel,
}) => {
  const { t } = useTranslation();
  const overlayRef = useRef<HTMLDivElement | null>(null);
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

  const handleConfirm = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await onConfirm();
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
            <AlertTriangle size={13} color={danger ? 'var(--icon-red)' : 'var(--icon-amber)'} />
            {title}
          </span>
          <button type="button" className="ops-btn ops-btn--xs ops-btn--ghost" onClick={onCancel} aria-label={t('common.close')}>
            <X size={13} />
          </button>
        </div>
        <div className="rmx-modal-body" style={{ padding: 14 }}>
          <div style={{ fontSize: 12.5, color: 'var(--text-primary)', lineHeight: 1.5 }}>{message}</div>
        </div>
        <div className="rmx-modal-footer" style={{ justifyContent: 'flex-end', gap: 8 }}>
          <button type="button" className="ops-btn ops-btn--sm" disabled={busy} onClick={onCancel}>
            {t('common.cancel')}
          </button>
          <button
            type="button"
            className={`ops-btn ops-btn--sm ${danger ? 'ops-btn--danger' : 'ops-btn--primary'}`}
            disabled={busy}
            onClick={() => void handleConfirm()}
            autoFocus
          >
            {busy && <Loader2 size={12} className="ops-spin" />}
            {confirmLabel ?? t('common.confirm')}
          </button>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(dialog, document.body) : dialog;
};
