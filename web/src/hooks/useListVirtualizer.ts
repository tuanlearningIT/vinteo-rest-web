import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

interface UseListVirtualizerOptions {
  rowHeight: number;
  threshold?: number;
  overscan?: number;
  resetKey?: string;
}

const BAND_ROWS = 4;

function computeWindow(scrollTop: number, viewportHeight: number, total: number, rowHeight: number, overscan: number) {
  const safeVh = Math.max(rowHeight, viewportHeight);
  const totalHeight = total * rowHeight;
  const maxScrollTop = Math.max(0, totalHeight - safeVh);
  const effectiveTop = Math.min(Math.max(0, scrollTop), maxScrollTop);

  let rawStart = Math.max(0, Math.floor(effectiveTop / rowHeight) - overscan);
  rawStart = rawStart - (rawStart % BAND_ROWS);
  // Giữ chỉ số bắt đầu chẵn (khớp với 1 dòng top-spacer đứng trước) để zebra :nth-child(even) không bị đảo nhịp
  if (rawStart > 0 && rawStart % 2 === 1) rawStart -= 1;
  const end = Math.min(total, Math.ceil((effectiveTop + safeVh) / rowHeight) + overscan + BAND_ROWS);
  return { start: Math.max(0, rawStart), end };
}

/**
 * Ảo hóa danh sách cố định chiều cao dòng bằng rAF + quantized window state (đồng bộ chuẩn bảng Điểm cầu).
 * Chỉ kích hoạt React re-render khi cửa sổ dòng [start, end] thực sự đổi (cuộn ngang = 0 re-render).
 */
export function useListVirtualizer<T>(
  items: readonly T[],
  { rowHeight, threshold = 30, overscan = 12, resetKey = '' }: UseListVirtualizerOptions
) {
  const [viewportHeight, setViewportHeight] = useState(360);
  const [windowState, setWindowState] = useState<{ key: string; start: number; end: number }>({
    key: resetKey,
    start: 0,
    end: 40,
  });

  const containerElRef = useRef<HTMLDivElement | null>(null);
  const [containerEl, setContainerEl] = useState<HTMLDivElement | null>(null);
  const scrollRafRef = useRef<number | null>(null);
  const totalRef = useRef(items.length);
  const viewportRef = useRef(viewportHeight);
  const resetKeyRef = useRef(resetKey);

  const attachContainer = useCallback((el: HTMLDivElement | null) => {
    containerElRef.current = el;
    setContainerEl((prev) => (prev === el ? prev : el));
  }, []);

  useEffect(() => {
    totalRef.current = items.length;
    viewportRef.current = viewportHeight;
    resetKeyRef.current = resetKey;
  }, [items.length, viewportHeight, resetKey]);

  const isVirtualized = items.length > threshold;

  useEffect(
    () => () => {
      if (scrollRafRef.current !== null) window.cancelAnimationFrame(scrollRafRef.current);
    },
    []
  );

  useEffect(() => {
    if (!containerEl) return;
    let cancelled = false;
    const measure = () => {
      const h = Math.round(containerEl.clientHeight || 0);
      if (h > 0) {
        viewportRef.current = h;
        setViewportHeight((prev) => (Math.abs(prev - h) >= 4 ? h : prev));
      }
      return h;
    };
    const measuredH = measure();
    const currentTop = containerEl.scrollTop || 0;
    const synced = computeWindow(currentTop, measuredH || viewportRef.current, totalRef.current, rowHeight, overscan);
    const curKey = resetKeyRef.current;
    queueMicrotask(() => {
      if (cancelled) return;
      setWindowState((prev) =>
        prev.key === curKey && prev.start === synced.start && prev.end === synced.end
          ? prev
          : { key: curKey, start: synced.start, end: synced.end }
      );
    });
    if (!isVirtualized || typeof ResizeObserver === 'undefined') {
      return () => {
        cancelled = true;
        if (scrollRafRef.current !== null) {
          window.cancelAnimationFrame(scrollRafRef.current);
          scrollRafRef.current = null;
        }
      };
    }
    const observer = new ResizeObserver((entries) => {
      const h = entries[0]?.contentRect.height;
      if (typeof h === 'number' && h > 0) {
        const rounded = Math.round(h);
        viewportRef.current = rounded;
        setViewportHeight((prev) => (Math.abs(prev - rounded) >= 4 ? rounded : prev));
      }
    });
    observer.observe(containerEl);
    return () => {
      cancelled = true;
      observer.disconnect();
      if (scrollRafRef.current !== null) {
        window.cancelAnimationFrame(scrollRafRef.current);
        scrollRafRef.current = null;
      }
    };
  }, [containerEl, isVirtualized, rowHeight, overscan]);

  useEffect(() => {
    let cancelled = false;
    if (containerElRef.current) {
      containerElRef.current.scrollTop = 0;
    }
    const initial = computeWindow(0, viewportRef.current, totalRef.current, rowHeight, overscan);
    queueMicrotask(() => {
      if (cancelled) return;
      setWindowState((prev) =>
        prev.key === resetKey && prev.start === initial.start && prev.end === initial.end
          ? prev
          : { key: resetKey, start: initial.start, end: initial.end }
      );
    });
    return () => {
      cancelled = true;
    };
  }, [resetKey, rowHeight, overscan]);

  const handleScroll = useCallback(() => {
    if (scrollRafRef.current !== null) return;
    scrollRafRef.current = window.requestAnimationFrame(() => {
      scrollRafRef.current = null;
      const top = containerElRef.current?.scrollTop ?? 0;
      const next = computeWindow(top, viewportRef.current, totalRef.current, rowHeight, overscan);
      const curKey = resetKeyRef.current;
      setWindowState((prev) =>
        prev.key === curKey && prev.start === next.start && prev.end === next.end
          ? prev
          : { key: curKey, start: next.start, end: next.end }
      );
    });
  }, [overscan, rowHeight]);

  const { visibleItems, topSpacerHeight, bottomSpacerHeight, startIndex, endIndex } = useMemo(() => {
    if (!isVirtualized) {
      return {
        visibleItems: items,
        topSpacerHeight: 0,
        bottomSpacerHeight: 0,
        startIndex: 0,
        endIndex: items.length,
      };
    }
    const total = items.length;
    const base =
      windowState.key === resetKey
        ? windowState
        : computeWindow(0, viewportHeight, total, rowHeight, overscan);
    const minVisibleWindow = Math.ceil(Math.max(rowHeight, viewportHeight) / rowHeight) + overscan;
    const maxStart = Math.max(0, total - minVisibleWindow);
    let start = Math.min(base.start, maxStart);
    if (start > 0 && start % 2 === 1) start -= 1;
    const end = Math.min(Math.max(base.end, start + minVisibleWindow), total);
    return {
      visibleItems: items.slice(start, end),
      topSpacerHeight: start * rowHeight,
      bottomSpacerHeight: Math.max(0, (total - end) * rowHeight),
      startIndex: start,
      endIndex: end,
    };
  }, [isVirtualized, items, overscan, resetKey, rowHeight, viewportHeight, windowState]);

  return {
    containerRef: attachContainer,
    isVirtualized,
    handleScroll,
    visibleItems,
    topSpacerHeight,
    bottomSpacerHeight,
    rowHeight,
    startIndex,
    endIndex,
  };
}
