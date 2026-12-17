import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { getCurrentUiZoom } from '@/constants/layout';
import { Z_INDEX } from '@/styles/zIndex';
import type { ContextMenuItem } from './contextMenuTypes';

interface Props {
  open: boolean;
  x: number;
  y: number;
  items: ContextMenuItem[];
  onClose: () => void;
}

const VIEWPORT_MARGIN = 8;

export function ContextMenu({ open, x, y, items, onClose }: Props) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number }>(() => {
    const zoom = typeof window !== 'undefined' ? getCurrentUiZoom() : 1;
    return { left: Math.round(x / zoom), top: Math.round(y / zoom) };
  });

  useLayoutEffect(() => {
    if (!open) return;
    const el = ref.current;
    const zoom = getCurrentUiZoom();
    const vw = window.innerWidth / zoom;
    const vh = window.innerHeight / zoom;
    const w = el?.offsetWidth || 230;
    const h = el?.offsetHeight || Math.min(items.length * 28 + 16, 420);
    const rawX = x / zoom;
    const rawY = y / zoom;

    const left =
      rawX + w <= vw - VIEWPORT_MARGIN
        ? Math.max(VIEWPORT_MARGIN, Math.round(rawX))
        : Math.max(VIEWPORT_MARGIN, Math.round(Math.min(rawX - w, vw - w - VIEWPORT_MARGIN)));
    const top =
      rawY + h <= vh - VIEWPORT_MARGIN
        ? Math.max(VIEWPORT_MARGIN, Math.round(rawY))
        : rawY - h >= VIEWPORT_MARGIN
          ? Math.round(rawY - h)
          : Math.max(VIEWPORT_MARGIN, Math.round(vh - h - VIEWPORT_MARGIN));

    setPos({ left, top });
  }, [open, x, y, items.length]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const onScroll = () => onClose();

    window.addEventListener('mousedown', onDown, true);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('mousedown', onDown, true);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onScroll);
    };
  }, [open, onClose]);

  if (!open || items.length === 0 || typeof document === 'undefined') return null;

  return createPortal(
    <div
      ref={ref}
      role="menu"
      className="fixed min-w-[210px] max-w-[290px] border border-[var(--border-strong)] bg-[var(--surface-panel)] text-[var(--text-primary)] shadow-[var(--shadow-pop)] py-0.5 select-none"
      style={{
        left: pos.left,
        top: pos.top,
        zIndex: Z_INDEX.floating,
        maxHeight: 'calc(100vh / var(--ui-zoom, 1) - 16px)',
        overflowY: 'auto',
      }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {items.map((item) => (
        <div key={item.id}>
          {item.dividerBefore && <div className="my-0.5 border-t border-[var(--border-subtle)]" />}
          {item.groupLabel && (
            <div className="px-2.5 pt-0.5 pb-0.5 text-[10px] font-bold uppercase tracking-wider text-[var(--text-dim)]">
              {item.groupLabel}
            </div>
          )}
          <button
            type="button"
            role="menuitem"
            disabled={item.disabled}
            onClick={() => {
              if (item.disabled) return;
              onClose();
              item.onSelect();
            }}
            className={`w-full flex items-center justify-between gap-2 px-2.5 py-1 text-left text-[11.5px] transition-colors ${
              item.disabled
                ? 'opacity-40 cursor-not-allowed'
                : item.danger
                  ? 'text-[var(--crit)] hover:bg-[color-mix(in_srgb,var(--crit)_14%,transparent)] cursor-pointer'
                  : 'hover:bg-[var(--surface-tab-hover)] cursor-pointer'
            }`}
          >
            <span className="flex items-center gap-2 min-w-0">
              {item.icon && (
                <span className="w-4 h-4 inline-flex items-center justify-center shrink-0">
                  {item.icon}
                </span>
              )}
              <span className="truncate">{item.label}</span>
            </span>
            {item.shortcut && (
              <span className="text-[10px] font-mono text-[var(--text-dim)] shrink-0">{item.shortcut}</span>
            )}
          </button>
        </div>
      ))}
    </div>,
    document.body
  );
}
