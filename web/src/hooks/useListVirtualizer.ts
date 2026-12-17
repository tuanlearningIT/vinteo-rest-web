import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

interface UseListVirtualizerOptions {
  rowHeight: number;
  threshold?: number;
  overscan?: number;
  resetKey?: string;
}

const BAND_ROWS = 4;

function computeWindow(scrollTop: number, viewportHeight: number, total: number, rowHeight: number, overscan: number) {
  const totalHeight = total * rowHeight;
  const maxScrollTop = Math.max(0, totalHeight - viewportHeight);
  const effectiveTop = Math.min(Math.max(0, scrollTop), maxScrollTop);

  let rawStart = Math.max(0, Math.floor(effectiveTop / rowHeight) - overscan);
  rawStart = rawStart - (rawStart % BAND_ROWS);
  if (rawStart > 0 && rawStart % 2 === 0) rawStart -= 1;
  const end = Math.min(total, Math.ceil((effectiveTop + viewportHeight) / rowHeight) + overscan + BAND_ROWS);
  return { start: Math.max(0, rawStart), end };
}

/**
 * Ảo hóa danh sách cố định chiều cao dòng bằng rAF + quantized window state.
 * Chỉ kích hoạt React re-render khi cửa sổ dòng [start, end] thực sự đổi (cuộn ngang = 0 re-render).
 */
export function useListVirtualizer<T>(
  items: readonly T[],
  { rowHeight, threshold = 80, overscan = 12, resetKey = '' }: UseListVirtualizerOptions
) {
  const [viewportHeight, setViewportHeight] = useState(320);
  const [windowState, setWindowState] = useState<{ key: string; start: number; end: number }>({
    key: resetKey,
    start: 0,
    end: 40,
  });

  const containerRef = useRef<HTMLDivElement | null>(null);
  const scrollRafRef = useRef<number | null>(null);
  const totalRef = useRef(items.length);
  const viewportRef = useRef(viewportHeight);
  const resetKeyRef = useRef(resetKey);

  useEffect(() => {
    totalRef.current = items.length;
    viewportRef.current = viewportHeight;
    resetKeyRef.current = resetKey;
  });

  const isVirtualized = items.length > threshold;

  useEffect(
    () => () => {
      if (scrollRafRef.current !== null) window.cancelAnimationFrame(scrollRafRef.current);
    },
    []
  );

  useEffect(() => {
    const el = containerRef.current;
    if (!el || !isVirtualized || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver((entries) => {
      const h = entries[0]?.contentRect.height;
      if (typeof h === 'number' && h > 0) {
        const rounded = Math.round(h);
        setViewportHeight((prev) => (Math.abs(prev - rounded) >= 4 ? rounded : prev));
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [isVirtualized]);

  useEffect(() => {
    if (containerRef.current) {
      containerRef.current.scrollTop = 0;
    }
    const initial = computeWindow(0, viewportRef.current, totalRef.current, rowHeight, overscan);
    queueMicrotask(() => {
      setWindowState((prev) =>
        prev.key === resetKey && prev.start === initial.start && prev.end === initial.end
          ? prev
          : { key: resetKey, start: initial.start, end: initial.end }
      );
    });
  }, [resetKey, rowHeight, overscan]);

  const handleScroll = useCallback(() => {
    if (scrollRafRef.current !== null) return;
    scrollRafRef.current = window.requestAnimationFrame(() => {
      scrollRafRef.current = null;
      const top = containerRef.current?.scrollTop ?? 0;
      const next = computeWindow(top, viewportRef.current, totalRef.current, rowHeight, overscan);
      const curKey = resetKeyRef.current;
      setWindowState((prev) =>
        prev.key === curKey && prev.start === next.start && prev.end === next.end
          ? prev
          : { key: curKey, start: next.start, end: next.end }
      );
    });
  }, [overscan, rowHeight]);

  const { visibleItems, topSpacerHeight, bottomSpacerHeight } = useMemo(() => {
    if (!isVirtualized) {
      return { visibleItems: items, topSpacerHeight: 0, bottomSpacerHeight: 0 };
    }
    const total = items.length;
    const base =
      windowState.key === resetKey
        ? windowState
        : computeWindow(0, viewportHeight, total, rowHeight, overscan);
    const start = Math.min(base.start, total);
    const end = Math.min(Math.max(base.end, start + Math.ceil(viewportHeight / rowHeight) + overscan), total);
    return {
      visibleItems: items.slice(start, end),
      topSpacerHeight: start * rowHeight,
      bottomSpacerHeight: Math.max(0, (total - end) * rowHeight),
    };
  }, [isVirtualized, items, overscan, resetKey, rowHeight, viewportHeight, windowState]);

  return {
    containerRef,
    isVirtualized,
    handleScroll,
    visibleItems,
    topSpacerHeight,
    bottomSpacerHeight,
  };
}
