// Shared constants across Frontend & Backend

export const DEFAULT_BRAND_ACCENT = '#0284c7';

export const DEFAULT_BRANDING = {
  appName: 'Vinteo Ops Console',
  subtitle: 'Trung tâm Điều hành Hội nghị Truyền hình',
  org: '',
  accent: DEFAULT_BRAND_ACCENT,
  logoUrl: '',
  backgroundUrl: '',
} as const;

export const COMMON_MOSAIC_CODES = ['108', '105', '106', '50', '10', '11', '1', '5', '4', '2', '3', '6', '15'] as const;

export const STORAGE_KEYS = {
  theme: 'vinteo_ops_theme_v1',
  touch: 'vinteo_ops_touch_v1',
  zoom: 'vinteo_ops_ui_zoom_v1',
  leftRail: 'vinteo_ops_left_w_v1',
  rightRail: 'vinteo_ops_right_w_v1',
  stageHeight: 'vinteo_ops_stage_h_v1',
  mcuHeight: 'vinteo_ops_mcu_h_v1',
  monitorHeight: 'vinteo_ops_monitor_h_v1',
} as const;

export const STAGE_RESIZE_BOUNDS = {
  defaultHeight: 245,
  minHeight: 150,
  maxHeight: 520,
} as const;

export const MCU_RESIZE_BOUNDS = {
  defaultHeight: 148,
  minHeight: 72,
  maxHeight: 360,
} as const;

export const MONITOR_RESIZE_BOUNDS = {
  defaultHeight: 156,
  minHeight: 100,
  maxHeight: 420,
} as const;

export const BANDWIDTH_KBPS_OPTIONS = [512, 1024, 2048, 4096, 6144, 8192] as const;
