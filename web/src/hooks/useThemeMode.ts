import { useCallback, useEffect, useState } from 'react';
import { STORAGE_KEYS, type ThemeMode } from '@/types/vinteo';
import { readStorage, writeStorage } from '@/utils/formatters';

function loadInitialTheme(): ThemeMode {
  const v = readStorage(STORAGE_KEYS.theme);
  if (v === 'dark' || v === 'light') return v;
  return 'light';
}

export function useThemeMode() {
  const [theme, setTheme] = useState<ThemeMode>(loadInitialTheme);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    writeStorage(STORAGE_KEYS.theme, theme);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#080c14' : '#eef2f6');
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((t) => (t === 'dark' ? 'light' : 'dark'));
  }, []);

  return { theme, setTheme, toggleTheme };
}
