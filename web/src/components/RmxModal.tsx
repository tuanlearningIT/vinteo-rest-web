import { useEffect, useRef, type CSSProperties, type FC, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Z_INDEX } from '@/styles/zIndex';
import { isTopmostModal } from '@/utils/modalStack';

export interface RmxModalProps {
  title: ReactNode;
  ariaLabel?: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  width?: number | string;
  maxWidth?: number | string;
  maxHeight?: number | string;
  zIndex?: number;
  bodyStyle?: CSSProperties;
  footerStyle?: CSSProperties;
  windowStyle?: CSSProperties;
  blocking?: boolean;
  rawContent?: boolean;
  dataTestId?: string;
}

export const RmxModal: FC<RmxModalProps> = ({
  title,
  ariaLabel,
  onClose,
  children,
  footer,
  width = 420,
  maxWidth = '94vw',
  maxHeight,
  zIndex = Z_INDEX.modal,
  bodyStyle,
  footerStyle,
  windowStyle,
  blocking = false,
  rawContent = false,
  dataTestId,
}) => {
  const { t } = useTranslation();
  const overlayRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isTopmostModal(overlayRef.current)) {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const modal = (
    <div
      ref={overlayRef}
      className="ops-modal-overlay"
      style={{ zIndex }}
      role="dialog"
      aria-modal="true"
      aria-label={ariaLabel}
      data-testid={dataTestId}
      data-no-window-drag={blocking ? 'true' : undefined}
      data-blocking-modal={blocking ? 'true' : undefined}
    >
      <div
        className="ops-panel rmx-modal-window"
        style={{ width, maxWidth, ...(maxHeight ? { maxHeight } : {}), ...windowStyle }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="rmx-pane-header rmx-modal-header" data-modal-drag-handle={blocking ? undefined : 'true'}>
          <span
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: 700 }}
            title={typeof title === 'string' ? title : ariaLabel}
          >
            {title}
          </span>
          <button type="button" className="ops-btn ops-btn--xs ops-btn--ghost" style={{ flexShrink: 0 }} aria-label={t('common.close')} onClick={onClose}>
            <X size={13} />
          </button>
        </div>

        {rawContent ? (
          children
        ) : (
          <>
            <div className="rmx-modal-body" style={bodyStyle}>
              {children}
            </div>
            {footer && (
              <div className="rmx-modal-footer" style={{ justifyContent: 'flex-end', gap: 8, ...footerStyle }}>
                {footer}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modal, document.body) : modal;
};
