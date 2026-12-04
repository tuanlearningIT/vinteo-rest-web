import { useCallback, useEffect, useRef, type MouseEvent as ReactMouseEvent } from 'react';
import { STORAGE_KEYS } from '@/types/vinteo';
import { readStorage, writeStorage } from '@/utils/formatters';

const DEFAULT_LEFT = 268;
const DEFAULT_RIGHT = 280;

export function useResizableSidebars() {
  const cleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    const savedLeft = Number(readStorage(STORAGE_KEYS.leftRail));
    if (savedLeft >= 200 && savedLeft <= 400) {
      document.documentElement.style.setProperty('--left-rail-w', `${savedLeft}px`);
    }
    const savedRight = Number(readStorage(STORAGE_KEYS.rightRail));
    if (savedRight >= 260 && savedRight <= 600) {
      document.documentElement.style.setProperty('--right-rail-w', `${savedRight}px`);
    }
    return () => {
      cleanupRef.current?.();
      cleanupRef.current = null;
    };
  }, []);

  const getZoom = () => {
    const z = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--ui-zoom'));
    return Number.isFinite(z) && z > 0 ? z : 1;
  };

  const startResizeLeft = useCallback((e: ReactMouseEvent) => {
    e.preventDefault();
    cleanupRef.current?.();
    const startX = e.clientX;
    const zoom = getZoom();
    const startW = parseInt(getComputedStyle(document.documentElement).getPropertyValue('--left-rail-w'), 10) || DEFAULT_LEFT;
    let latest = startW;

    const onMove = (ev: MouseEvent) => {
      latest = Math.max(200, Math.min(400, Math.round(startW + (ev.clientX - startX) / zoom)));
      document.documentElement.style.setProperty('--left-rail-w', `${latest}px`);
    };
    const cleanup = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      window.removeEventListener('blur', onUp);
      if (cleanupRef.current === cleanup) cleanupRef.current = null;
    };
    const onUp = () => {
      writeStorage(STORAGE_KEYS.leftRail, String(latest));
      cleanup();
    };
    cleanupRef.current = cleanup;
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    window.addEventListener('blur', onUp);
  }, []);

  const startResizeRight = useCallback((e: ReactMouseEvent) => {
    e.preventDefault();
    cleanupRef.current?.();
    const startX = e.clientX;
    const zoom = getZoom();
    const startW = parseInt(getComputedStyle(document.documentElement).getPropertyValue('--right-rail-w'), 10) || DEFAULT_RIGHT;
    let latest = startW;

    const onMove = (ev: MouseEvent) => {
      latest = Math.max(260, Math.min(600, Math.round(startW - (ev.clientX - startX) / zoom)));
      document.documentElement.style.setProperty('--right-rail-w', `${latest}px`);
    };
    const cleanup = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      window.removeEventListener('blur', onUp);
      if (cleanupRef.current === cleanup) cleanupRef.current = null;
    };
    const onUp = () => {
      writeStorage(STORAGE_KEYS.rightRail, String(latest));
      cleanup();
    };
    cleanupRef.current = cleanup;
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    window.addEventListener('blur', onUp);
  }, []);

  const resetLeftWidth = useCallback(() => {
    document.documentElement.style.setProperty('--left-rail-w', `${DEFAULT_LEFT}px`);
    writeStorage(STORAGE_KEYS.leftRail, String(DEFAULT_LEFT));
  }, []);

  const resetRightWidth = useCallback(() => {
    document.documentElement.style.setProperty('--right-rail-w', `${DEFAULT_RIGHT}px`);
    writeStorage(STORAGE_KEYS.rightRail, String(DEFAULT_RIGHT));
  }, []);

  return {
    startResizeLeft,
    startResizeRight,
    resetLeftWidth,
    resetRightWidth,
  };
}
