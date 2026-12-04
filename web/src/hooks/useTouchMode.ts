import { useCallback, useEffect, useState } from 'react';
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
