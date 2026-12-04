import type { CSSProperties, FC } from 'react';

export type DotState = 'online' | 'connecting' | 'warning' | 'error' | 'disconnected';

export interface StatusDotProps {
  state: DotState;
  size?: number;
  pulse?: boolean;
  title?: string;
  style?: CSSProperties;
}

const COLORS: Record<DotState, { bg: string; ring?: string; defaultTitle: string }> = {
  online: {
    bg: 'var(--status-success)',
    defaultTitle: 'Trực tuyến / Đang kết nối',
  },
  connecting: {
    bg: 'var(--status-info)',
    ring: 'var(--accent-ring)',
    defaultTitle: 'Đang kết nối...',
  },
  warning: {
    bg: 'var(--status-warning)',
    defaultTitle: 'Cảnh báo',
  },
  error: {
    bg: 'var(--status-danger)',
    ring: 'var(--status-danger-ring)',
    defaultTitle: 'Lỗi kết nối',
  },
  disconnected: {
    bg: 'var(--text-dim)',
    defaultTitle: 'Chưa kết nối / Đã ngắt',
  },
};

export const StatusDot: FC<StatusDotProps> = ({
  state,
  size = 7,
  pulse,
  title,
  style,
}) => {
  const cfg = COLORS[state] || COLORS.disconnected;
  const shouldPulse = pulse ?? (state === 'connecting');
  return (
    <span
      className={shouldPulse ? 'ops-live-dot' : undefined}
      title={title || cfg.defaultTitle}
      style={{
        display: 'inline-block',
        width: size,
        height: size,
        borderRadius: '50%',
        flexShrink: 0,
        backgroundColor: cfg.bg,
        boxShadow: cfg.ring ? `0 0 0 2px ${cfg.ring}` : undefined,
        ...style,
      }}
    />
  );
};
