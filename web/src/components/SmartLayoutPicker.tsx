import { useEffect, useRef, useState, type CSSProperties, type FC } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, LayoutGrid } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { getCurrentUiZoom } from '@/constants/layout';
import { translateMosaic } from '@/i18n';
import { Z_INDEX } from '@/styles/zIndex';
import { MOSAICS, MOSAIC_LIST, type MosaicDefinition } from '@/types/vinteo';

const COMMON_CODES = ['105', '108', '106', '50', '10', '11', '1', '5', '4', '2', '27', '6', '7'];

const MiniLayoutGlyph: FC<{ m: MosaicDefinition; active: boolean }> = ({ m, active }) => {
  if (m.auto) {
    return (
      <div
        style={{
          width: 44,
          height: 25,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: active ? 'var(--badge-sky-bg)' : 'var(--surface-sub)',
          border: `1px solid ${active ? 'var(--accent-primary)' : 'var(--border-default)'}`,
          fontSize: 8.5,
          fontWeight: 800,
          color: active ? 'var(--text-accent)' : 'var(--text-muted)',
        }}
      >
        AUTO
      </div>
    );
  }
  const maxArea = Math.max(...m.cells.map((c) => c.w * c.h));
  return (
    <svg
      width="44"
      height="25"
      viewBox="0 0 44 25"
      style={{
        display: 'block',
        backgroundColor: 'var(--surface-stage)',
        border: '1px solid var(--border-default)',
        flexShrink: 0,
      }}
      aria-hidden="true"
    >
      {m.cells.map((c, i) => {
        const isMainTile = c.w * c.h >= maxArea * 0.92;
        return (
          <rect
            key={i}
            x={c.x * 42 + 1.5}
            y={c.y * 23 + 1.5}
            width={Math.max(1.5, c.w * 42 - 1.2)}
            height={Math.max(1.5, c.h * 23 - 1.2)}
            fill={
              active
                ? isMainTile
                  ? 'var(--accent-primary)'
                  : 'color-mix(in srgb, var(--accent-primary) 42%, var(--surface-panel))'
                : isMainTile
                  ? 'var(--text-muted)'
                  : 'var(--border-strong)'
            }
          />
        );
      })}
    </svg>
  );
};

export interface SmartLayoutPickerProps {
  currentCode: string | null;
  disabled?: boolean;
  onSelect?: (code: string) => void;
  fullWidth?: boolean;
  size?: 'sm' | 'md';
  buttonHeight?: number;
  prefix?: string;
  headerTitle?: string;
  autoOption?: { code: string; label: string };
  excludeAutoMosaics?: boolean;
  collapseLabel?: boolean;
}

export const SmartLayoutPicker: FC<SmartLayoutPickerProps> = ({
  currentCode,
  disabled,
  onSelect,
  fullWidth = false,
  size = 'sm',
  buttonHeight,
  prefix,
  headerTitle,
  autoOption,
  excludeAutoMosaics = false,
  collapseLabel = false,
}) => {
  const { t } = useTranslation();
  const resolvedHeaderTitle = headerTitle || t('mosaic.pickerHeader');
  const [open, setOpen] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [popPos, setPopPos] = useState<{ left: number; top?: number; bottom?: number }>({ left: 8, top: 8 });
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const popRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target;
      if (t instanceof Node && !wrapRef.current?.contains(t) && !popRef.current?.contains(t)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const onResize = () => setOpen(false);
    const onScroll = (e: Event) => {
      const t = e.target;
      if (t instanceof Node && popRef.current?.contains(t)) return;
      setOpen(false);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', onResize);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [open]);

  const toggleOpen = () => {
    if (open) {
      setOpen(false);
      return;
    }
    const rect = wrapRef.current?.getBoundingClientRect();
    if (rect) {
      const zoom = getCurrentUiZoom();
      const vw = window.innerWidth / zoom;
      const vh = window.innerHeight / zoom;
      const left = rect.left / zoom;
      const top = rect.top / zoom;
      const bottom = rect.bottom / zoom;
      const popWidth = Math.min(344, Math.max(200, vw - 16));
      const clampedLeft = Math.max(8, Math.min(left, vw - popWidth - 8));
      const spaceBelow = vh - bottom;
      const openUp = spaceBelow < 320 && top > spaceBelow;
      setPopPos(
        openUp
          ? { left: Math.round(clampedLeft), bottom: Math.round(vh - top + 4) }
          : { left: Math.round(clampedLeft), top: Math.round(bottom + 4) }
      );
    }
    setOpen(true);
  };

  const baseList: MosaicDefinition[] = excludeAutoMosaics
    ? MOSAIC_LIST.filter((m) => !m.auto)
    : MOSAIC_LIST;

  const autoDef: MosaicDefinition | null = autoOption
    ? { code: autoOption.code, name: autoOption.label, label: autoOption.label, auto: 'auto', cells: [] }
    : null;

  const fullList: MosaicDefinition[] = autoDef ? [autoDef, ...baseList] : baseList;

  const cur =
    autoDef && currentCode === autoDef.code
      ? autoDef
      : currentCode
        ? MOSAICS[currentCode] || baseList.find((x) => x.code === currentCode) || null
        : null;

  const list = showAll
    ? fullList
    : fullList.filter(
        (x) =>
          (autoDef && x.code === autoDef.code) ||
          COMMON_CODES.includes(x.code) ||
          x.code === currentCode
      );

  const curLabel = cur
    ? cur.auto && autoOption && cur.code === autoOption.code
      ? cur.label
      : translateMosaic(cur.code, cur.label)
    : null;
  const labelText = curLabel ? (prefix ? `${prefix} ${curLabel}` : curLabel) : t('mosaic.layoutFallback');

  return (
    <div ref={wrapRef} style={{ position: 'relative', width: fullWidth ? '100%' : undefined, minWidth: 0 }}>
      <button
        type="button"
        className={`ops-btn ${size === 'md' ? '' : 'ops-btn--sm'}${collapseLabel ? ' ops-cmd-layout-btn' : ''}`}
        style={{
          ...(fullWidth ? { width: '100%', justifyContent: 'space-between' } : {}),
          ...(size === 'md'
            ? { height: 34, padding: '0 10px', fontSize: 12.5, fontWeight: 500, backgroundColor: 'var(--surface-input)' }
            : {}),
          ...(buttonHeight != null ? { height: buttonHeight } : {}),
        }}
        disabled={disabled}
        onClick={toggleOpen}
        title={curLabel ? `${resolvedHeaderTitle}: ${curLabel}` : resolvedHeaderTitle}
        aria-label={curLabel ? `${resolvedHeaderTitle}: ${curLabel}` : resolvedHeaderTitle}
      >
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, minWidth: 0, overflow: 'hidden' }}>
          <LayoutGrid size={13} color="var(--text-accent)" style={{ flexShrink: 0 }} />
          <span
            className={collapseLabel ? 'ops-cmd-label' : undefined}
            style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
          >
            {labelText}
          </span>
        </span>
        <ChevronDown
          size={12}
          color="var(--text-muted)"
          className={collapseLabel ? 'ops-cmd-chevron' : undefined}
          style={{ flexShrink: 0 }}
        />
      </button>

      {open &&
        createPortal(
          <div ref={popRef} data-testid="smart-layout-popover" className="ops-popover" style={{ ...styles.popover, ...popPos }}>
            <div style={styles.head}>
              <span style={{ fontWeight: 700, fontSize: 12 }}>{resolvedHeaderTitle}</span>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span className="ops-badge">{t('mosaic.templateCount', { count: list.length })}</span>
                <button type="button" className="ops-btn ops-btn--xs ops-btn--ghost" onClick={() => setShowAll((v) => !v)}>
                  {showAll ? t('mosaic.popular') : t('mosaic.allCount', { count: fullList.length })}
                </button>
              </div>
            </div>
            <div style={styles.grid}>
              {list.map((m) => {
                const active = m.code === currentCode;
                const itemLabel = m.auto && autoOption && m.code === autoOption.code ? m.label : translateMosaic(m.code, m.label);
                return (
                  <button
                    key={m.code}
                    type="button"
                    style={{ ...styles.tile, ...(active ? styles.tileActive : {}) }}
                    title={m.auto ? itemLabel : t('mosaic.tileTitle', { label: itemLabel, cells: m.cells.length, code: m.code })}
                    onClick={() => {
                      onSelect?.(m.code);
                      setOpen(false);
                    }}
                  >
                    <MiniLayoutGlyph m={m} active={active} />
                    <div style={styles.tileLabel}>
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{itemLabel}</span>
                      {active && <Check size={11} color="var(--text-accent)" />}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};

const styles: Record<string, CSSProperties> = {
  popover: {
    position: 'fixed',
    width: 344,
    maxWidth: 'calc(100vw / var(--ui-zoom, 1) - 16px)',
    maxHeight: 'min(420px, calc(72vh / var(--ui-zoom, 1)))',
    display: 'flex',
    flexDirection: 'column',
    zIndex: Z_INDEX.floating,
    overflow: 'hidden',
  },
  head: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '7px 10px',
    borderBottom: '1px solid var(--border-subtle)',
    backgroundColor: 'var(--surface-sub)',
  },
  grid: {
    padding: 8,
    display: 'grid',
    gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
    gap: 6,
    overflowY: 'auto',
  },
  tile: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: 5,
    padding: '7px 5px 6px',
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: 'var(--border-subtle)',
    backgroundColor: 'var(--surface-panel)',
    color: 'var(--text-primary)',
    cursor: 'pointer',
  },
  tileActive: {
    borderColor: 'var(--accent-primary)',
    backgroundColor: 'var(--surface-tab-active)',
  },
  tileLabel: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    width: '100%',
    fontSize: 10.5,
    fontWeight: 600,
  },
};
