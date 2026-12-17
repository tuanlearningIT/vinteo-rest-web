import { memo, useEffect, useRef, useState, type CSSProperties, type FC } from 'react';
import { Maximize2, MonitorPlay, Play, RefreshCw, Square } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { opsApi } from '@/services';
import type { ConferenceSummary } from '@/types/vinteo';

export interface LiveMonitorPanelProps {
  mcuId: string;
  confId: string;
  conf: ConferenceSummary | null;
  videoHeight?: number;
  backgroundUrl?: string;
  run: <T>(label: string, fn: () => Promise<T>) => Promise<T | null>;
}

const LiveMonitorPanelComponent: FC<LiveMonitorPanelProps> = ({ mcuId, confId, conf, videoHeight, backgroundUrl, run }) => {
  const { t } = useTranslation();
  const [loadingTarget, setLoadingTarget] = useState<string | null>(null);
  const [mon, setMon] = useState<{ status: 'off' | 'on'; url: string | null; mcu: string | null; conf: string | null }>({
    status: 'off',
    url: null,
    mcu: null,
    conf: null,
  });
  const [monKey, setMonKey] = useState(0);
  const videoBoxRef = useRef<HTMLDivElement | null>(null);
  const reqSeqRef = useRef(0);
  const activeMonRef = useRef<{ mcu: string; conf: string } | null>(null);

  const currentTarget = `${mcuId}:${confId}`;
  const loading = loadingTarget === currentTarget;
  const isLive = mon.status === 'on' && !!mon.url && mon.mcu === mcuId && mon.conf === confId && !!conf?.active;

  useEffect(() => {
    activeMonRef.current = mon.status === 'on' && mon.mcu && mon.conf ? { mcu: mon.mcu, conf: mon.conf } : null;
  }, [mon]);

  // Invalidate in-flight requests and clean up previous monitor session when switching MCU/conference
  useEffect(() => {
    reqSeqRef.current += 1;
    const prev = activeMonRef.current;
    if (prev && (prev.mcu !== mcuId || prev.conf !== confId)) {
      activeMonRef.current = null;
      setMon({ status: 'off', url: null, mcu: null, conf: null });
      void opsApi.stopMonitor(prev.mcu, prev.conf).catch(() => {});
    }
  }, [mcuId, confId]);

  // Reset monitor state if conference stops while monitoring
  useEffect(() => {
    if (!conf?.active && activeMonRef.current && activeMonRef.current.conf === confId) {
      activeMonRef.current = null;
      setMon({ status: 'off', url: null, mcu: null, conf: null });
    }
  }, [conf?.active, confId]);

  useEffect(() => {
    return () => {
      const prev = activeMonRef.current;
      if (prev) {
        activeMonRef.current = null;
        void opsApi.stopMonitor(prev.mcu, prev.conf).catch(() => {});
      }
    };
  }, []);

  const stopMonitor = () => {
    const prev = activeMonRef.current ?? (mon.mcu && mon.conf ? { mcu: mon.mcu, conf: mon.conf } : null);
    activeMonRef.current = null;
    setMon({ status: 'off', url: null, mcu: null, conf: null });
    if (prev) void opsApi.stopMonitor(prev.mcu, prev.conf).catch(() => {});
  };

  const startMonitor = async () => {
    if (loading || !mcuId || !confId) return;
    const seq = ++reqSeqRef.current;
    const target = `${mcuId}:${confId}`;
    setLoadingTarget(target);
    try {
      const r = await run(t('monitor.connectAction'), () => opsApi.monitor(mcuId, confId));
      if (seq !== reqSeqRef.current) return;
      if (r?.url) setMon({ status: 'on', url: r.url, mcu: mcuId, conf: confId });
    } finally {
      if (seq === reqSeqRef.current) setLoadingTarget((cur) => (cur === target ? null : cur));
    }
  };

  return (
    <div data-rmx-pane="monitor" style={{ flexShrink: 0 }}>
      <div className="rmx-pane-header">
        <span
          style={{ display: 'flex', alignItems: 'center', gap: 5, flex: 1, minWidth: 0, overflow: 'hidden' }}
          title={t('monitor.title')}
        >
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 }}>
            {t('monitor.title')}
          </span>
        </span>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4, flexShrink: 0 }} onClick={(e) => e.stopPropagation()}>
          {isLive && mon.url && (
            <>
              <button
                type="button"
                className="ops-btn ops-btn--xs ops-btn--ghost"
                style={{ width: 20, height: 20, padding: 0 }}
                onClick={() => {
                  void opsApi.stopMonitor(mcuId, confId).catch(() => {}).finally(() => setMonKey((k) => k + 1));
                }}
                title={t('monitor.reloadStream')}
                aria-label={t('monitor.reloadStream')}
              >
                <RefreshCw size={11} />
              </button>
              <a
                className="ops-btn ops-btn--xs ops-btn--ghost"
                style={{ width: 20, height: 20, padding: 0 }}
                href={mon.url}
                target="_blank"
                rel="noopener noreferrer"
                title={t('monitor.openFullscreenWindow')}
                aria-label={t('monitor.openFullscreenWindow')}
              >
                <Maximize2 size={11} />
              </a>
            </>
          )}
        </div>
      </div>

      <div style={{ backgroundColor: 'var(--surface-panel)' }}>
          <div
            ref={videoBoxRef}
            data-testid="live-monitor-backdrop"
            style={{
              ...styles.videoBox,
              height: videoHeight ?? (isLive ? 210 : 156),
              ...(!isLive && backgroundUrl
                ? {
                    backgroundImage: `linear-gradient(rgba(8, 13, 24, 0.72), rgba(8, 13, 24, 0.78)), url(${backgroundUrl})`,
                    backgroundSize: 'cover',
                    backgroundPosition: 'center',
                  }
                : undefined),
            }}
          >
            {isLive && mon.url ? (
              <iframe
                key={monKey}
                src={mon.url}
                title={t('monitor.iframeTitle', { conf: mon.conf || '' })}
                style={{ width: '100%', height: '100%', border: 'none', display: 'block' }}
                allow="camera; microphone; autoplay; fullscreen; display-capture"
                referrerPolicy="no-referrer"
              />
            ) : (
              <div style={styles.standby}>
                <MonitorPlay size={20} color="var(--text-accent)" />
                <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-on-media)', marginTop: 4 }}>
                  {t('monitor.standbyTitle')}
                </div>
                <div style={{ fontSize: 10.5, color: 'var(--text-on-media-muted)', marginTop: 2 }}>
                  {conf?.active
                    ? t('monitor.roomActiveDesc', { room: conf.number || confId })
                    : t('monitor.roomInactiveDesc', { room: confId || '—' })}
                </div>
              </div>
            )}
          </div>

          <div style={styles.monControls}>
            <span
              style={{ fontSize: 11, color: isLive ? 'var(--text-success)' : 'var(--text-muted)', fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0 }}
              title={isLive ? t('monitor.watchingState', { conf: mon.conf || '' }) : t('monitor.readyState')}
            >
              {isLive ? t('monitor.watchingState', { conf: mon.conf || '' }) : t('monitor.readyState')}
            </span>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 3, flexShrink: 0 }}>
              <button
                type="button"
                className="ops-btn ops-btn--xs"
                style={{ padding: '0 5px' }}
                disabled={!isLive}
                onClick={() => {
                  if (videoBoxRef.current?.requestFullscreen) {
                    void videoBoxRef.current.requestFullscreen().catch(() => {});
                  }
                }}
                title={t('monitor.fullscreenTitle')}
                aria-label={t('monitor.fullscreenTitle')}
              >
                <Maximize2 size={10} />
              </button>
              <button
                type="button"
                className="ops-btn ops-btn--xs ops-btn--primary"
                style={{ padding: '0 7px' }}
                disabled={!conf?.active || isLive || loading}
                onClick={() => void startMonitor()}
              >
                <Play size={10} /> {loading ? t('monitor.connectingBtn') : t('monitor.startBtn')}
              </button>
              <button
                type="button"
                className="ops-btn ops-btn--xs ops-btn--danger"
                style={{ padding: '0 7px' }}
                disabled={!isLive}
                onClick={stopMonitor}
              >
                <Square size={10} /> {t('monitor.stopBtn')}
              </button>
            </div>
          </div>
        </div>
    </div>
  );
};

export const LiveMonitorPanel = memo(LiveMonitorPanelComponent);

const styles: Record<string, CSSProperties> = {
  videoBox: { width: '100%', backgroundColor: 'var(--surface-media)', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  standby: { textAlign: 'center', padding: '10px 12px', display: 'flex', flexDirection: 'column', alignItems: 'center' },
  monControls: {
    minHeight: 32,
    padding: '4px 8px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    overflowX: 'auto',
    backgroundColor: 'var(--surface-sub)',
    borderTop: '1px solid var(--border-subtle)',
  },
};
