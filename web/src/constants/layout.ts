/**
 * Shared responsive breakpoints, resize bounds & UI zoom helpers.
 */
export const BREAKPOINTS = {
  mobileMax: 639,
  narrowMax: 767,
  compactMax: 1024,
  compactLaptopMax: 1366,
  ultrawideMin: 2048,
} as const;

export const POPOVER_BOUNDS = {
  viewportMargin: 8,
  pinMenuWidth: 210,
  pinMenuHeight: 230,
  batchMenuHeight: 250,
} as const;

export const PANE_RESIZE_BOUNDS = {
  minHeight: 60,
  maxHeight: 2000,
  siblingReserve: 80,
} as const;

export function getCurrentUiZoom(): number {
  if (typeof document === 'undefined') return 1;
  const raw = document.documentElement.style.getPropertyValue('--ui-zoom');
  const parsed = Number.parseFloat(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
}
