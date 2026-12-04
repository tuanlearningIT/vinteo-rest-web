// Shared constants across Frontend & Backend

export const DEFAULT_BRAND_ACCENT = '#0284c7';

export const DEFAULT_BRANDING = {
  appName: 'Vinteo Operations Console',
  subtitle: 'Trung tâm Điều hành Hội nghị Truyền hình',
  org: '',
  accent: DEFAULT_BRAND_ACCENT,
  logoUrl: '',
} as const;

export const COMMON_MOSAIC_CODES = ['108', '105', '106', '50', '10', '11', '1', '5', '4', '2', '3', '6', '15'] as const;

export const STORAGE_KEYS = {
  theme: 'vinteo_ops_theme_v1',
  touch: 'vinteo_ops_touch_v1',
  zoom: 'vinteo_ops_ui_zoom_v1',
  leftRail: 'vinteo_ops_left_w_v1',
  rightRail: 'vinteo_ops_right_w_v1',
} as const;
