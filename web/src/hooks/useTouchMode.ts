import { useCallback, useEffect, useState, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { STORAGE_KEYS } from '@/types/vinteo';
import { readStorage, writeStorage } from '@/utils/formatters';

function loadInitialTouch(): boolean {
  const v = readStorage(STORAGE_KEYS.touch) ?? readStorage('mcu-console.touch');
  if (v === '1' || v === '0') return v === '1';
  return typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
}

export function useTouchMode() {
  const [touchMode, setTouchMode] = useState<boolean>(loadInitialTouch);

  useEffect(() => {
    document.documentElement.setAttribute('data-touch', touchMode ? '1' : '0');
    writeStorage(STORAGE_KEYS.touch, touchMode ? '1' : '0');
  }, [touchMode]);

  const toggleTouch = useCallback(() => {
    setTouchMode((v) => !v);
  }, []);

  return { touchMode, setTouchMode, toggleTouch };
}

export interface LongPressEventLike {
  clientX: number;
  clientY: number;
  preventDefault: () => void;
  stopPropagation: () => void;
  longPress: true;
}

let suppressUntil = 0;
/** True right after a long-press fired: use it to ignore the click that may follow on release. */
export const justLongPressed = (): boolean => Date.now() < suppressUntil;

let timer: ReturnType<typeof setTimeout> | null = null;
let start: { x: number; y: number } | null = null;
let fired = false;
const clearPress = () => {
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
};

/**
 * Long-press handlers for touch/pen: fires onLongPress(eventLike) after `ms` without moving.
 */
export function longPress<T extends HTMLElement = HTMLElement>(
  onLongPress: (e: LongPressEventLike) => void,
  ms = 550
) {
  return {
    onPointerDown: (e: ReactPointerEvent<T>) => {
      if (e.pointerType === 'mouse') return;
      start = { x: e.clientX, y: e.clientY };
      fired = false;
      const ev: LongPressEventLike = {
        clientX: e.clientX,
        clientY: e.clientY,
        preventDefault() {},
        stopPropagation() {},
        longPress: true,
      };
      clearPress();
      timer = setTimeout(() => {
        timer = null;
        fired = true;
        suppressUntil = Date.now() + 5000;
        onLongPress(ev);
      }, ms);
    },
    onPointerMove: (e: ReactPointerEvent<T>) => {
      if (timer && start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 10) {
        clearPress();
      }
    },
    onPointerUp: () => {
      clearPress();
      if (fired) {
        fired = false;
        suppressUntil = Date.now() + 250;
      }
    },
    onPointerCancel: () => {
      clearPress();
      if (fired) {
        fired = false;
        suppressUntil = Date.now() + 250;
      }
    },
  };
}

/** Context-menu handler that ignores the browser's own long-press contextmenu when ours already fired. */
export const onCtx =
  <T extends HTMLElement = HTMLElement>(fn: (e: ReactMouseEvent<T>) => void) =>
  (e: ReactMouseEvent<T>) => {
    if (justLongPressed()) {
      e.preventDefault();
      return;
    }
    if (timer) {
      clearPress();
      fired = true;
      suppressUntil = Date.now() + 5000;
    }
    fn(e);
  };
