import { useCallback, useEffect, useRef, type PointerEvent as ReactPointerEvent } from 'react';
import { getCurrentUiZoom } from '@/constants/layout';
import { STORAGE_KEYS } from '@/types/vinteo';

export const DEFAULT_LEFT_RAIL_W = 248;
export const DEFAULT_RIGHT_RAIL_W = 340;

const MIN_LEFT_W = 50;
const MAX_LEFT_W = 3200;
const MIN_RIGHT_W = 50;
const MAX_RIGHT_W = 3200;
const MIN_CENTER_W = 64;
const SINGLE_RESIZER_W = 6;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(value)));
}

function getEffectiveViewportWidth(): number {
  if (typeof window === 'undefined') return 1440;
  return window.innerWidth / getCurrentUiZoom();
}

function isSidebarVisible(selector: string): boolean {
  if (typeof document === 'undefined') return false;
  const els = Array.from(document.querySelectorAll<HTMLElement>(selector));
  for (const el of els) {
    if (el.getClientRects().length > 0) return true;
  }
  return false;
}

function getComputedCssPx(cssVar: string, fallback: number): number {
  if (typeof window === 'undefined') return fallback;
  const raw = window.getComputedStyle(document.documentElement).getPropertyValue(cssVar);
  const parsed = Number.parseFloat(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function loadSavedWidth(key: string, min: number, max: number): number | null {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw) {
      const parsed = Number.parseInt(raw, 10);
      if (Number.isFinite(parsed)) return clamp(parsed, min, max);
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

export function useResizableSidebars() {
  const leftCustomRef = useRef<number | null>(loadSavedWidth(STORAGE_KEYS.leftRail, MIN_LEFT_W, MAX_LEFT_W));
  const rightCustomRef = useRef<number | null>(loadSavedWidth(STORAGE_KEYS.rightRail, MIN_RIGHT_W, MAX_RIGHT_W));
  const activeCleanupRef = useRef<(() => void) | null>(null);

  const applyCustomWidths = useCallback(() => {
    const vw = getEffectiveViewportWidth();
    const rootStyle = document.documentElement.style;

    const customLeft = leftCustomRef.current;
    const customRight = rightCustomRef.current;

    const leftInDom = isSidebarVisible('.cockpit-left');
    const rightInDom = isSidebarVisible('.cockpit-right');
    const assumeBoth = !leftInDom && !rightInDom;
    const leftVisible = assumeBoth || leftInDom;
    const rightVisible = assumeBoth || rightInDom;
    const resizersW = (leftVisible ? SINGLE_RESIZER_W : 0) + (rightVisible ? SINGLE_RESIZER_W : 0);

    // When the user hasn't dragged custom widths yet, keep exact desktop defaults on wide
    // screens and proportionally scale rails on narrower viewports so all 3 panes stay side-by-side.
    if (customLeft === null && customRight === null) {
      const defaultTotal = (leftVisible ? DEFAULT_LEFT_RAIL_W : 0) + (rightVisible ? DEFAULT_RIGHT_RAIL_W : 0);
      const comfortableSidebarsBudget = Math.min(
        Math.floor((vw - resizersW) * 0.56),
        vw - MIN_CENTER_W - resizersW
      );
      if (defaultTotal > 0 && defaultTotal > comfortableSidebarsBudget) {
        const scale = Math.max(0, comfortableSidebarsBudget / defaultTotal);
        if (leftVisible) {
          const fittedLeft = clamp(DEFAULT_LEFT_RAIL_W * scale, MIN_LEFT_W, DEFAULT_LEFT_RAIL_W);
          rootStyle.setProperty('--left-rail-w', `${fittedLeft}px`);
        } else {
          rootStyle.removeProperty('--left-rail-w');
        }
        if (rightVisible) {
          const fittedRight = clamp(DEFAULT_RIGHT_RAIL_W * scale, MIN_RIGHT_W, DEFAULT_RIGHT_RAIL_W);
          rootStyle.setProperty('--right-rail-w', `${fittedRight}px`);
        } else {
          rootStyle.removeProperty('--right-rail-w');
        }
      } else {
        rootStyle.removeProperty('--left-rail-w');
        rootStyle.removeProperty('--right-rail-w');
      }
      return;
    }

    const effectiveLeft = leftVisible ? (customLeft ?? getComputedCssPx('--left-rail-w', DEFAULT_LEFT_RAIL_W)) : 0;
    const effectiveRight = rightVisible ? (customRight ?? getComputedCssPx('--right-rail-w', DEFAULT_RIGHT_RAIL_W)) : 0;

    const budget = Math.max(
      (leftVisible ? MIN_LEFT_W : 0) + (rightVisible ? MIN_RIGHT_W : 0),
      vw - MIN_CENTER_W - resizersW
    );
    let l = customLeft !== null ? clamp(customLeft, MIN_LEFT_W, MAX_LEFT_W) : null;
    let r = customRight !== null ? clamp(customRight, MIN_RIGHT_W, MAX_RIGHT_W) : null;

    if (effectiveLeft + effectiveRight > budget) {
      const overflow = effectiveLeft + effectiveRight - budget;
      if (rightVisible && r !== null) {
        const reduceRight = Math.min(overflow, Math.max(0, r - MIN_RIGHT_W));
        r -= reduceRight;
        const remaining = overflow - reduceRight;
        if (remaining > 0 && leftVisible && l !== null) {
          l = Math.max(MIN_LEFT_W, l - remaining);
        }
      } else if (leftVisible && l !== null) {
        l = Math.max(MIN_LEFT_W, l - overflow);
      }
    }

    if (l !== null) rootStyle.setProperty('--left-rail-w', `${Math.round(l)}px`);
    else rootStyle.removeProperty('--left-rail-w');

    if (r !== null) rootStyle.setProperty('--right-rail-w', `${Math.round(r)}px`);
    else rootStyle.removeProperty('--right-rail-w');
  }, []);

  useEffect(() => {
    applyCustomWidths();

    let rafId = 0;
    const scheduleApply = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        applyCustomWidths();
      });
    };

    const onReset = () => {
      leftCustomRef.current = null;
      rightCustomRef.current = null;
      try {
        window.localStorage.removeItem(STORAGE_KEYS.leftRail);
        window.localStorage.removeItem(STORAGE_KEYS.rightRail);
      } catch {
        // ignore
      }
      applyCustomWidths();
    };

    window.addEventListener('resize', scheduleApply, { passive: true });
    window.addEventListener('ops:layout-rails-changed', scheduleApply);
    window.addEventListener('ops:reset-display-defaults', onReset);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', scheduleApply);
      window.removeEventListener('ops:layout-rails-changed', scheduleApply);
      window.removeEventListener('ops:reset-display-defaults', onReset);
      activeCleanupRef.current?.();
      activeCleanupRef.current = null;
    };
  }, [applyCustomWidths]);

  const beginDrag = useCallback((e: ReactPointerEvent<HTMLElement>, side: 'left' | 'right', min: number, max: number) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    activeCleanupRef.current?.();

    const cssVar = side === 'left' ? '--left-rail-w' : '--right-rail-w';
    const fallbackW = side === 'left' ? DEFAULT_LEFT_RAIL_W : DEFAULT_RIGHT_RAIL_W;
    const startX = e.clientX;
    const startW = (side === 'left' ? leftCustomRef.current : rightCustomRef.current) ?? getComputedCssPx(cssVar, fallbackW);
    const storageKey = side === 'left' ? STORAGE_KEYS.leftRail : STORAGE_KEYS.rightRail;
    const zoom = getCurrentUiZoom();
    let latestW = startW;

    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';

    const onMove = (ev: PointerEvent) => {
      const rawDelta = side === 'left' ? ev.clientX - startX : startX - ev.clientX;
      const vw = getEffectiveViewportWidth();
      const leftVisible = isSidebarVisible('.cockpit-left');
      const rightVisible = isSidebarVisible('.cockpit-right');
      const resizersW = (leftVisible ? SINGLE_RESIZER_W : 0) + (rightVisible ? SINGLE_RESIZER_W : 0);
      const otherW =
        side === 'left'
          ? rightVisible
            ? (rightCustomRef.current ?? getComputedCssPx('--right-rail-w', DEFAULT_RIGHT_RAIL_W))
            : 0
          : leftVisible
            ? (leftCustomRef.current ?? getComputedCssPx('--left-rail-w', DEFAULT_LEFT_RAIL_W))
            : 0;
      const dynamicMax = Math.min(max, Math.max(min, vw - MIN_CENTER_W - resizersW - otherW));
      latestW = clamp(startW + rawDelta / zoom, min, dynamicMax);
      document.documentElement.style.setProperty(cssVar, `${latestW}px`);
    };

    const finish = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', finish);
      window.removeEventListener('blur', finish);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      activeCleanupRef.current = null;

      if (side === 'left') leftCustomRef.current = latestW;
      else rightCustomRef.current = latestW;
      try {
        window.localStorage.setItem(storageKey, String(latestW));
      } catch {
        // ignore
      }
    };

    activeCleanupRef.current = finish;
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', finish);
    window.addEventListener('blur', finish);
  }, []);

  const startResizeLeft = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => beginDrag(e, 'left', MIN_LEFT_W, MAX_LEFT_W),
    [beginDrag]
  );

  const resetLeftWidth = useCallback(() => {
    leftCustomRef.current = null;
    try {
      window.localStorage.removeItem(STORAGE_KEYS.leftRail);
    } catch {
      // ignore
    }
    applyCustomWidths();
  }, [applyCustomWidths]);

  const startResizeRight = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => beginDrag(e, 'right', MIN_RIGHT_W, MAX_RIGHT_W),
    [beginDrag]
  );

  const resetRightWidth = useCallback(() => {
    rightCustomRef.current = null;
    try {
      window.localStorage.removeItem(STORAGE_KEYS.rightRail);
    } catch {
      // ignore
    }
    applyCustomWidths();
  }, [applyCustomWidths]);

  return {
    startResizeLeft,
    resetLeftWidth,
    startResizeRight,
    resetRightWidth,
  };
}
