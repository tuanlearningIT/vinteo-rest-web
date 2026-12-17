import type { CSSProperties } from 'react';
import { Z_INDEX } from '@/styles/zIndex';

export const VIRTUAL_THRESHOLD = 30;
export const VIRTUAL_ROW_HEIGHT = 31;
export const VIRTUAL_OVERSCAN = 12;
export const VIRTUAL_BAND_ROWS = 4;

export const stripProtoPrefix = (s: string): string => s.replace(/^(?:SIP|H323)\//i, '');

export function computeVirtualWindow(scrollTop: number, viewportH: number, total: number, rowHeight: number) {
  const maxScroll = Math.max(0, total * rowHeight - viewportH);
  const top = Math.min(Math.max(0, scrollTop), maxScroll);
  let start = Math.max(0, Math.floor(top / rowHeight) - VIRTUAL_OVERSCAN);
  start = start - (start % VIRTUAL_BAND_ROWS);
  if (start > 0 && start % 2 === 1) start -= 1;
  const end = Math.min(total, Math.ceil((top + viewportH) / rowHeight) + VIRTUAL_OVERSCAN + VIRTUAL_BAND_ROWS);
  return { start: Math.max(0, start), end };
}

export const fmtKbps = (v?: number | null): string => {
  if (v == null) return '—';
  return v >= 1000 ? `${(v / 1000).toFixed(1)}M` : `${v}k`;
};

export const lossColor = (v?: number | null): string => {
  if (v == null) return 'var(--text-muted)';
  if (v < 1) return 'var(--text-success)';
  if (v < 5) return 'var(--badge-amber-text)';
  return 'var(--badge-red-text)';
};

export const participantGroupStyles: Record<string, CSSProperties> = {
  wrap: { display: 'flex', flexDirection: 'column', gap: 0, flex: '1 1 0%', minWidth: 0, minHeight: 0, overflow: 'hidden' },
  toolbar: {
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
    padding: '6px 8px',
    borderBottom: '1px solid var(--border-subtle)',
    flexShrink: 0,
  },
  iconGroup: { display: 'inline-flex', alignItems: 'center', gap: 2 },
  actBtn: { width: 21, height: 21, padding: 0 },
  selectDrop: {
    position: 'fixed',
    minWidth: 215,
    maxWidth: 'calc(100vw / var(--ui-zoom, 1) - 16px)',
    padding: 5,
    zIndex: Z_INDEX.popover,
    display: 'flex',
    flexDirection: 'column',
    gap: 1,
  },
  dropItem: {
    width: '100%',
    padding: '6px 9px',
    border: 'none',
    borderRadius: 'var(--radius-sm)',
    background: 'transparent',
    color: 'var(--text-primary)',
    fontSize: 12,
    fontWeight: 600,
    textAlign: 'left',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 14,
    cursor: 'pointer',
  },
  dropCount: {
    fontSize: 11,
    fontWeight: 700,
    color: 'var(--text-muted)',
  },
  transferBar: { display: 'flex', alignItems: 'center', gap: 8, padding: '6px 10px', flexWrap: 'wrap', flexShrink: 0 },
  rowActBtn: { width: 21, height: 21, padding: 0 },
  rowActOff: {
    backgroundColor: 'var(--badge-red-bg)',
    borderColor: 'var(--badge-red-border)',
    color: 'var(--badge-red-text)',
  },
};
