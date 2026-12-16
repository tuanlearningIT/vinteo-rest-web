import { readStorage, writeStorage } from '@/utils/formatters';
import type { OpsSliceCreator, UiSlice } from './types';

const THEME_KEY = 'vinteo_ops_theme_v1';
const ZOOM_KEY = 'vinteo_ops_zoom_v1';
const LEFT_COLLAPSED_KEY = 'vinteo_ops_left_collapsed_v1';

function readInitialTheme() {
  const saved = readStorage(THEME_KEY);
  return saved === 'light' ? 'light' : 'dark';
}

function readInitialZoom() {
  const n = Number(readStorage(ZOOM_KEY));
  return Number.isFinite(n) && n >= 0.75 && n <= 1.25 ? n : 1;
}

export const createUiSlice: OpsSliceCreator<UiSlice> = (set) => ({
  theme: readInitialTheme(),
  uiZoom: readInitialZoom(),
  leftCollapsed: readStorage(LEFT_COLLAPSED_KEY) === '1',
  rightOpen: true,
  rightRailTab: 'directory',
  activeAdminModule: null,
  showChangePw: false,
  showCreateConf: false,

  setTheme: (theme) => {
    writeStorage(THEME_KEY, theme);
    if (typeof document !== 'undefined') document.documentElement.setAttribute('data-theme', theme);
    set({ theme });
  },
  toggleTheme: () =>
    set((s) => {
      const next = s.theme === 'dark' ? 'light' : 'dark';
      writeStorage(THEME_KEY, next);
      if (typeof document !== 'undefined') document.documentElement.setAttribute('data-theme', next);
      return { theme: next };
    }),
  setUiZoom: (uiZoom) => {
    const clamped = Math.min(1.25, Math.max(0.75, uiZoom));
    writeStorage(ZOOM_KEY, String(clamped));
    if (typeof document !== 'undefined') {
      document.documentElement.style.setProperty('--ui-zoom', String(clamped));
    }
    set({ uiZoom: clamped });
  },
  setLeftCollapsed: (leftCollapsed) => {
    writeStorage(LEFT_COLLAPSED_KEY, leftCollapsed ? '1' : '0');
    set({ leftCollapsed });
  },
  toggleLeftCollapsed: () =>
    set((s) => {
      const next = !s.leftCollapsed;
      writeStorage(LEFT_COLLAPSED_KEY, next ? '1' : '0');
      return { leftCollapsed: next };
    }),
  setRightOpen: (rightOpen) => set({ rightOpen }),
  toggleRightOpen: () => set((s) => ({ rightOpen: !s.rightOpen })),
  setRightRailTab: (rightRailTab) => set({ rightRailTab }),
  setActiveAdminModule: (activeAdminModule) => set({ activeAdminModule }),
  setShowChangePw: (showChangePw) => set({ showChangePw }),
  setShowCreateConf: (showCreateConf) => set({ showCreateConf }),
});
