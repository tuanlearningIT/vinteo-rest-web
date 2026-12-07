import { memo, useEffect, useRef, useState, type CSSProperties, type FC } from 'react';
import { ChevronDown, ChevronRight, Maximize2, MonitorPlay, Play, RefreshCw, Square } from 'lucide-react';
import { StatusDot } from '@/components/StatusDot';
import { opsApi } from '@/services';
import type { ConferenceSummary } from '@/types/vinteo';

export interface LiveMonitorPanelProps {
  mcuId: string;
  confId: string;
  conf: ConferenceSummary | null;
  run: <T>(label: string, fn: () => Promise<T>) => Promise<T | null>;
}

const LiveMonitorPanelComponent: FC<LiveMonitorPanelProps> = ({ mcuId, confId, conf, run }) => {
  const [monOpen, setMonOpen] = useState(true);
  const [loadingTarget, setLoadingTarget] = useState<string | null>(null);
  const [mon, setMon] = useState<{ status: 'off' | 'on'; url: string | null; mcu: string | null; conf: string | null }>({
    status: 'off',
    url: null,
    mcu: null,
    conf: null,
  });
  const [monKey, setMonKey] = useState(0);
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
      const r = await run('Kết nối giám sát', () => opsApi.monitor(mcuId, confId));
      if (seq !== reqSeqRef.current) return;
      if (r?.url) setMon({ status: 'on', url: r.url, mcu: mcuId, conf: confId });
    } finally {
      if (seq === reqSeqRef.current) setLoadingTarget((cur) => (cur === target ? null : cur));
    }
  };

  return (
    <div style={{ flexShrink: 0, borderBottom: '1px solid var(--border-default)' }}>
      <div className="rmx-pane-header" style={{ height: 28, cursor: 'pointer' }} onClick={() => setMonOpen((v) => !v)}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
          {monOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
          <StatusDot state={isLive ? 'online' : 'disconnected'} size={6} pulse={isLive} />
          <span>Giám sát trực tiếp</span>
        </span>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }} onClick={(e) => e.stopPropagation()}>
          {isLive && mon.url && (
            <>
              <button
                type="button"
                className="ops-btn ops-btn--xs ops-btn--ghost"
                style={{ width: 20, height: 20, padding: 0 }}
                onClick={() => {
                  void opsApi.stopMonitor(mcuId, confId).catch(() => {}).finally(() => setMonKey((k) => k + 1));
                }}
                title="Tải lại luồng giám sát"
                aria-label="Tải lại luồng giám sát"
              >
                <RefreshCw size={11} />
              </button>
              <a
                className="ops-btn ops-btn--xs ops-btn--ghost"
                style={{ width: 20, height: 20, padding: 0 }}
                href={mon.url}
                target="_blank"
                rel="noopener noreferrer"
                title="Mở toàn màn hình"
                aria-label="Mở toàn màn hình"
              >
                <Maximize2 size={11} />
              </a>
            </>
          )}
        </div>
      </div>

      {monOpen && (
        <div style={{ backgroundColor: 'var(--surface-panel)' }}>
          <div style={{ ...styles.videoBox, height: isLive ? 230 : 170 }}>
            {isLive && mon.url ? (
              <iframe
                key={monKey}
                src={mon.url}
                title={`Giám sát ${mon.conf}`}
                style={{ width: '100%', height: '100%', border: 'none', display: 'block' }}
                allow="camera; microphone; autoplay; fullscreen; display-capture"
                referrerPolicy="no-referrer"
              />
            ) : (
              <div style={styles.standby}>
                <MonitorPlay size={20} color="var(--text-accent)" />
                <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-on-media)', marginTop: 4 }}>
                  Bấm Giám sát để xem hình ảnh trực tiếp.
                </div>
                <div style={{ fontSize: 10.5, color: 'var(--text-on-media-muted)', marginTop: 2 }}>
                  {conf?.active ? `Phòng ${conf.number || confId} đang hoạt động` : `Hội nghị ${confId || '—'} chưa bật`}
                </div>
              </div>
            )}
          </div>

          <div style={styles.monControls}>
            <span style={{ fontSize: 11, color: isLive ? 'var(--text-success)' : 'var(--text-muted)', fontWeight: 600 }}>
              {isLive ? `Đang xem #${mon.conf}` : 'Sẵn sàng'}
            </span>
            <div style={{ display: 'flex', gap: 4 }}>
              <button
                type="button"
                className="ops-btn ops-btn--xs ops-btn--primary"
                disabled={!conf?.active || isLive || loading}
                onClick={() => void startMonitor()}
              >
                <Play size={10} /> {loading ? 'Đang kết nối...' : 'Giám sát'}
              </button>
              <button
                type="button"
                className="ops-btn ops-btn--xs ops-btn--danger"
                disabled={!isLive}
                onClick={stopMonitor}
              >
                <Square size={10} /> Dừng
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export const LiveMonitorPanel = memo(LiveMonitorPanelComponent);

const styles: Record<string, CSSProperties> = {
  videoBox: { width: '100%', backgroundColor: 'var(--surface-media)', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  standby: { textAlign: 'center', padding: '10px 12px', display: 'flex', flexDirection: 'column', alignItems: 'center' },
  monControls: {
    height: 32,
    padding: '0 8px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'var(--surface-sub)',
    borderTop: '1px solid var(--border-subtle)',
  },
};
