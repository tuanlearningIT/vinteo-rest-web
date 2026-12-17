import { useEffect, useRef, useState, type CSSProperties, type FC } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { getAppLocale, setAppLocale, type AppLocale } from '@/i18n';
import { Z_INDEX } from '@/styles/zIndex';

export interface LanguageSwitcherProps {
  variant?: 'brandbar' | 'surface' | 'calendar';
  compact?: boolean;
}

const LOCALE_OPTIONS: Array<{ code: AppLocale; label: string }> = [
  { code: 'vi', label: 'Tiếng Việt' },
  { code: 'en', label: 'English' },
];

export const LanguageSwitcher: FC<LanguageSwitcherProps> = ({ variant = 'brandbar' }) => {
  const { t, i18n } = useTranslation();
  const active: AppLocale = i18n.language === 'en' ? 'en' : getAppLocale();
  const [open, setOpen] = useState(false);
  const [menuPos, setMenuPos] = useState<{ top: number; right: number }>({ top: 0, right: 8 });
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target;
      if (target instanceof Node && !triggerRef.current?.contains(target) && !menuRef.current?.contains(target)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const onClose = () => setOpen(false);
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', onClose);
    window.addEventListener('scroll', onClose, true);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onClose);
      window.removeEventListener('scroll', onClose, true);
    };
  }, [open]);

  const toggleOpen = () => {
    if (open) {
      setOpen(false);
      return;
    }
    const rect = triggerRef.current?.getBoundingClientRect();
    if (rect) {
      setMenuPos({
        top: Math.min(window.innerHeight - 96, rect.bottom + 4),
        right: Math.max(8, window.innerWidth - rect.right),
      });
    }
    setOpen(true);
  };

  const selectLocale = (next: AppLocale) => {
    setOpen(false);
    if (next !== active) {
      void setAppLocale(next);
    }
  };

  const isBrandbar = variant === 'brandbar';
  const isCalendar = variant === 'calendar';

  const triggerStyle: CSSProperties = isCalendar
    ? {}
    : {
        ...styles.trigger,
        ...(isBrandbar ? styles.triggerBrandbar : styles.triggerSurface),
      };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={t('app.languageLabel')}
        title={active === 'vi' ? t('app.switchToEn') : t('app.switchToVi')}
        onClick={toggleOpen}
        className={
          isCalendar
            ? 'inline-flex items-center gap-1 h-8 px-2.5 border border-[var(--cal-border)] bg-[var(--cal-cell)] text-[var(--cal-text-primary)] hover:bg-[var(--cal-hover)] text-[11px] font-bold cursor-pointer shrink-0'
            : undefined
        }
        style={triggerStyle}
      >
        <span>{active.toUpperCase()}</span>
        <ChevronDown
          size={11}
          style={{
            flexShrink: 0,
            opacity: 0.78,
            transform: open ? 'rotate(180deg)' : undefined,
            transition: 'transform 0.14s ease',
          }}
        />
      </button>

      {open &&
        createPortal(
          <div
            ref={menuRef}
            role="listbox"
            aria-label={t('app.languageLabel')}
            className="ops-popover"
            style={{
              ...styles.menu,
              top: menuPos.top,
              right: menuPos.right,
            }}
          >
            {LOCALE_OPTIONS.map(({ code, label }) => {
              const selected = active === code;
              return (
                <button
                  key={code}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  className="ops-menu-item"
                  style={{
                    ...styles.option,
                    ...(selected ? styles.optionActive : undefined),
                  }}
                  onClick={() => selectLocale(code)}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                    <span className="ops-mono" style={styles.codeTag}>
                      {code.toUpperCase()}
                    </span>
                    <span>{label}</span>
                  </span>
                  {selected && <Check size={12} color="var(--text-accent)" style={{ flexShrink: 0 }} />}
                </button>
              );
            })}
          </div>,
          document.body
        )}
    </>
  );
};

const styles: Record<string, CSSProperties> = {
  trigger: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    fontSize: 11,
    fontWeight: 700,
    letterSpacing: '0.02em',
    cursor: 'pointer',
    flexShrink: 0,
    borderWidth: 1,
    borderStyle: 'solid',
    borderRadius: 'var(--radius-sm)',
  },
  triggerBrandbar: {
    height: 26,
    padding: '0 7px',
    backgroundColor: 'var(--rmx-brandbar-btn-bg)',
    borderColor: 'var(--rmx-brandbar-btn-border)',
    color: 'var(--rmx-brandbar-fg)',
  },
  triggerSurface: {
    height: 28,
    padding: '0 9px',
    backgroundColor: 'var(--surface-panel)',
    borderColor: 'var(--border-default)',
    color: 'var(--text-primary)',
  },
  menu: {
    position: 'fixed',
    minWidth: 148,
    padding: 4,
    zIndex: Z_INDEX.dialog + 20,
    display: 'flex',
    flexDirection: 'column',
    gap: 2,
  },
  option: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    width: '100%',
    padding: '6px 8px',
    border: 'none',
    borderRadius: 'var(--radius-xs)',
    color: 'var(--text-primary)',
    fontSize: 12,
    fontWeight: 500,
    cursor: 'pointer',
    textAlign: 'left',
  },
  optionActive: {
    backgroundColor: 'var(--surface-tab-active)',
    color: 'var(--text-accent)',
    fontWeight: 700,
  },
  codeTag: {
    fontSize: 10,
    fontWeight: 700,
    padding: '1px 4px',
    borderRadius: 'var(--radius-xs)',
    backgroundColor: 'var(--surface-sub)',
    border: '1px solid var(--border-subtle)',
    color: 'var(--text-secondary)',
  },
};
