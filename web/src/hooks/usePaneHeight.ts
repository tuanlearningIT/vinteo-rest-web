import { useCallback, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { getCurrentUiZoom } from '@/constants/layout';

export interface PaneHeightBounds {
  defaultHeight: number;
  minHeight: number;
  maxHeight: number;
}

export function usePaneHeight(storageKey: string, bounds: PaneHeightBounds) {
  const [height, setHeight] = useState<number | null>(() => {
    const raw = Number(localStorage.getItem(storageKey));
    return Number.isFinite(raw) && raw >= bounds.minHeight && raw <= bounds.maxHeight ? raw : null;
  });

  const reset = useCallback(() => {
    setHeight(null);
    localStorage.removeItem(storageKey);
  }, [storageKey]);

  const onPointerDown = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault();
      const zoom = getCurrentUiZoom();
      const startY = e.clientY;
      const startH = height ?? bounds.defaultHeight;
      let latest = startH;
      let rafId = 0;

      document.body.style.cursor = 'row-resize';
      document.body.style.userSelect = 'none';

      const onMove = (ev: PointerEvent) => {
        latest = Math.max(bounds.minHeight, Math.min(bounds.maxHeight, Math.round(startH + (ev.clientY - startY) / zoom)));
        if (rafId === 0) {
          rafId = window.requestAnimationFrame(() => {
            rafId = 0;
            setHeight(latest);
          });
        }
      };

      const finish = () => {
        if (rafId !== 0) {
          window.cancelAnimationFrame(rafId);
          rafId = 0;
          setHeight(latest);
        }
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', finish);
        window.removeEventListener('pointercancel', finish);
        window.removeEventListener('blur', finish);
        document.body.style.cursor = '';
        document.body.style.userSelect = '';
        try {
          localStorage.setItem(storageKey, String(latest));
        } catch {
          // ignore storage errors
        }
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', finish);
      window.addEventListener('pointercancel', finish);
      window.addEventListener('blur', finish);
    },
    [bounds.defaultHeight, bounds.maxHeight, bounds.minHeight, height, storageKey]
  );

  return { height, reset, onPointerDown };
}
