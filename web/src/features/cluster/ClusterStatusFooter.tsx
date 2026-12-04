import { memo, useEffect, useRef, useState, type CSSProperties, type FC } from 'react';
import { AlertTriangle, Bell, CheckCircle2, Trash2, Wifi, WifiOff, X } from 'lucide-react';
import { Z_INDEX } from '@/styles/zIndex';
import type { AlertItem, VinteoLicenseSummary } from '@/types/vinteo';
import { formatTimeVi } from '@/utils/formatters';

export interface ClusterStatusFooterProps {
  online: boolean;
  alerts?: AlertItem[];
  unreadAlerts?: number;
  onMarkAlertsRead?: () => void;
  onClearAlerts?: () => void;
  portUsed?: number;
  portTotal?: number;
  licenseSummary?: VinteoLicenseSummary | null;
  mcuOk?: boolean;
}

const ClusterStatusFooterComponent: FC<ClusterStatusFooterProps> = ({
  online,
  alerts = [],
  unreadAlerts = 0,
  onMarkAlertsRead,
  onClearAlerts,
  portUsed = 0,
  portTotal = 0,
  licenseSummary = null,
  mcuOk = true,
}) => {
  const [showAlerts, setShowAlerts] = useState(false);
  const [showLicense, setShowLicense] = useState(false);
  const footerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!showAlerts && !showLicense) return;
    const onDown = (e: MouseEvent) => {
      if (footerRef.current && e.target instanceof Node && !footerRef.current.contains(e.target)) {
        setShowAlerts(false);
        setShowLicense(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowAlerts(false);
        setShowLicense(false);
      }
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [showAlerts, showLicense]);

  const toggleAlerts = () => {
    setShowLicense(false);
    setShowAlerts((v) => {
      if (!v) onMarkAlertsRead?.();
      return !v;
    });
  };

  const latest = alerts[0] || null;
  const effUsed = licenseSummary ? licenseSummary.totalUsed : portUsed;
  const effTotal = licenseSummary ? licenseSummary.totalLimit : portTotal;
  const pct = effTotal > 0 ? Math.min(100, Math.round((effUsed / effTotal) * 100)) : 0;
  const gaugeColor = pct > 85 ? 'var(--status-danger)' : pct > 65 ? 'var(--status-warning)' : 'var(--accent-primary)';
  const hasError = alerts.some((a) => a.level === 'error');
  const activeBuckets = licenseSummary?.buckets || [];
  const primaryLabel =
    activeBuckets.length === 1
      ? `${activeBuckets[0].label}:`
      : activeBuckets.length > 1
        ? 'License:'
        : 'Cổng:';
  const licenseTooltip = licenseSummary
    ? `Vinteo License (${licenseSummary.type}) — ${
        activeBuckets.map((b) => `${b.label}: ${b.used}/${b.total}`).join(' · ') || `${effUsed}/${effTotal}`
      } · Điểm cầu online: ${licenseSummary.onlineParticipants} (Nhấp để xem chi tiết)`
    : 'Cổng kết nối đang sử dụng / Tổng giấy phép';

  return (
    <footer ref={footerRef} style={styles.footer}>
      <div style={styles.zone}>
        <button
          type="button"
          style={{
            ...styles.alertBtn,
            ...(unreadAlerts > 0 || hasError ? styles.alertBtnDanger : {}),
          }}
          onClick={toggleAlerts}
        >
          <Bell size={11} />
          <span>Cảnh báo Hệ thống</span>
          {unreadAlerts > 0 && <span style={styles.unreadPill}>{unreadAlerts}</span>}
        </button>

        <span style={styles.connBadge}>
          {online ? <Wifi size={11} color="var(--text-success)" /> : <WifiOff size={11} color="var(--status-danger)" />}
          <span style={{ color: online ? 'var(--text-success)' : 'var(--badge-red-text)', fontWeight: 600 }}>
            {online ? 'Backend đã kết nối' : 'Mất kết nối Backend'}
          </span>
        </span>

        {latest && (
          <span style={styles.ticker} title={latest.text}>
            · {latest.text}
          </span>
        )}
      </div>

      <div style={styles.zone}>
        <button
          type="button"
          style={styles.portBtn}
          title={licenseTooltip}
          onClick={() => {
            setShowAlerts(false);
            setShowLicense((v) => !v);
          }}
        >
          <span style={{ color: 'var(--text-muted)', fontSize: 10.5, fontWeight: 600 }}>{primaryLabel}</span>
          {activeBuckets.length > 1 ? (
            <span className="ops-mono ops-tabular" style={{ display: 'inline-flex', gap: 6, fontSize: 10, fontWeight: 700, color: 'var(--text-primary)' }}>
              {activeBuckets.map((b) => (
                <span key={b.key} style={styles.bucketChip}>
                  {b.label} {b.used}/{b.total}
                </span>
              ))}
            </span>
          ) : (
            <div style={styles.portGaugeBox}>
              <div style={{ ...styles.portGaugeFill, width: `${pct}%`, backgroundColor: gaugeColor }} />
              <span className="ops-mono ops-tabular" style={styles.portGaugeLabel}>
                {effUsed} / {effTotal || '—'}
              </span>
            </div>
          )}
        </button>

        <span
          style={{
            ...styles.healthBadge,
            color: !online || !mcuOk ? 'var(--badge-red-text)' : pct > 85 ? 'var(--badge-amber-text)' : 'var(--text-success)',
          }}
        >
          {!online || !mcuOk ? (
            <>
              <AlertTriangle size={11} /> Hệ thống: Cảnh báo
            </>
          ) : (
            <>
              <CheckCircle2 size={11} /> Hệ thống: Ổn định
            </>
          )}
        </span>
      </div>

      {showLicense && (
        <div className="ops-popover" style={styles.licensePopover}>
          <div style={styles.alertsHeader}>
            <span style={{ fontWeight: 700, fontSize: 12 }}>
              Chi tiết Giấy phép Vinteo MCU
            </span>
            <button type="button" className="ops-btn ops-btn--xs ops-btn--ghost" onClick={() => setShowLicense(false)}>
              <X size={12} />
            </button>
          </div>
          {licenseSummary ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--text-muted)' }}>
                <span>
                  Loại license:{' '}
                  <strong style={{ color: 'var(--text-primary)', textTransform: 'uppercase' }}>
                    {licenseSummary.type}
                  </strong>
                </span>
                <span>
                  Điểm cầu online:{' '}
                  <strong className="ops-mono" style={{ color: 'var(--text-primary)' }}>
                    {licenseSummary.onlineParticipants}
                  </strong>
                </span>
              </div>
              {activeBuckets.length === 0 ? (
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Không có nhóm giấy phép nào được cấp.</div>
              ) : (
                activeBuckets.map((b) => {
                  const bpct = b.total > 0 ? Math.min(100, Math.round((b.used / b.total) * 100)) : 0;
                  const bcolor =
                    bpct > 85 ? 'var(--status-danger)' : bpct > 65 ? 'var(--status-warning)' : 'var(--accent-primary)';
                  return (
                    <div key={b.key} style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5 }}>
                        <span style={{ fontWeight: 600 }}>{b.label}</span>
                        <span className="ops-mono ops-tabular" style={{ fontWeight: 700 }}>
                          {b.used} / {b.total} ({bpct}%)
                        </span>
                      </div>
                      <div style={{ height: 6, backgroundColor: 'var(--surface-sub)', borderRadius: 3, overflow: 'hidden', border: '1px solid var(--border-subtle)' }}>
                        <div style={{ height: '100%', width: `${bpct}%`, backgroundColor: bcolor }} />
                      </div>
                    </div>
                  );
                })
              )}
              <div className="ops-mono" style={{ fontSize: 10, color: 'var(--text-dim)', textAlign: 'right' }}>
                Nguồn: /api/v2/system/licenses · Cập nhật {formatTimeVi(licenseSummary.updatedAt)}
              </div>
            </div>
          ) : (
            <div style={{ padding: '10px 4px', fontSize: 11.5, color: 'var(--text-muted)' }}>
              Chưa chọn MCU hoặc không đọc được thông tin giấy phép từ Vinteo.
            </div>
          )}
        </div>
      )}

      {showAlerts && (
        <div className="ops-popover" style={styles.alertsPopover}>
          <div style={styles.alertsHeader}>
            <span style={{ fontWeight: 700, fontSize: 12 }}>Nhật ký Cảnh báo Hệ thống ({alerts.length})</span>
            <div style={{ display: 'flex', gap: 4 }}>
              {alerts.length > 0 && (
                <button type="button" className="ops-btn ops-btn--xs ops-btn--ghost" onClick={onClearAlerts}>
                  <Trash2 size={11} /> Xóa hết
                </button>
              )}
              <button type="button" className="ops-btn ops-btn--xs ops-btn--ghost" onClick={() => setShowAlerts(false)}>
                <X size={12} />
              </button>
            </div>
          </div>

          <div style={styles.alertsList}>
            {alerts.length === 0 ? (
              <div style={{ padding: '18px 8px', textAlign: 'center', fontSize: 12, color: 'var(--text-muted)' }}>
                Chưa có cảnh báo nào.
              </div>
            ) : (
              alerts.map((a) => (
                <div
                  key={a.id}
                  style={{
                    ...styles.alertItem,
                    borderLeftColor:
                      a.level === 'error'
                        ? 'var(--status-danger)'
                        : a.level === 'warn'
                          ? 'var(--status-warning)'
                          : 'var(--status-info)',
                  }}
                >
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--text-primary)' }}>{a.text}</div>
                    <div className="ops-mono" style={{ fontSize: 10, color: 'var(--text-dim)', marginTop: 2 }}>
                      {formatTimeVi(a.ts)}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </footer>
  );
};

export const ClusterStatusFooter = memo(ClusterStatusFooterComponent);

const styles: Record<string, CSSProperties> = {
  footer: {
    height: 'var(--footer-h)',
    backgroundColor: 'var(--surface-sub)',
    borderTop: '1px solid var(--border-default)',
    padding: '0 8px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    fontSize: 11,
    position: 'relative',
    zIndex: Z_INDEX.footer,
    userSelect: 'none',
  },
  zone: { display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 },
  alertBtn: {
    height: 18,
    padding: '0 7px',
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: 'var(--border-default)',
    backgroundColor: 'var(--surface-panel)',
    color: 'var(--text-primary)',
    display: 'inline-flex',
    alignItems: 'center',
    gap: 5,
    fontSize: 10.5,
    fontWeight: 600,
    cursor: 'pointer',
  },
  alertBtnDanger: {
    backgroundColor: 'var(--status-danger-end)',
    borderColor: 'var(--status-danger-end)',
    color: '#ffffff',
  },
  unreadPill: { padding: '0 4px', fontSize: 9.5, fontWeight: 800, backgroundColor: 'rgba(255,255,255,0.22)' },
  connBadge: { display: 'inline-flex', alignItems: 'center', gap: 4, whiteSpace: 'nowrap' },
  ticker: { color: 'var(--text-muted)', fontSize: 10.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 360 },
  portBtn: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 5,
    whiteSpace: 'nowrap',
    border: 'none',
    background: 'transparent',
    padding: '0 2px',
    cursor: 'pointer',
    color: 'inherit',
  },
  bucketChip: {
    padding: '0 5px',
    height: 15,
    lineHeight: '14px',
    border: '1px solid var(--border-default)',
    backgroundColor: 'var(--surface-panel)',
    borderRadius: 2,
  },
  licensePopover: {
    position: 'absolute',
    right: 8,
    bottom: 'calc(100% + 6px)',
    width: 310,
    maxWidth: 'calc(100vw / var(--ui-zoom, 1) - 24px)',
    padding: 12,
    display: 'flex',
    flexDirection: 'column',
    gap: 8,
    zIndex: Z_INDEX.popover,
  },
  portGaugeBox: {
    position: 'relative',
    width: 72,
    height: 15,
    border: '1px solid var(--border-default)',
    backgroundColor: 'var(--surface-panel)',
    overflow: 'hidden',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  },
  portGaugeFill: { position: 'absolute', left: 0, top: 0, bottom: 0, opacity: 0.28 },
  portGaugeLabel: { position: 'relative', zIndex: 1, fontSize: 10, fontWeight: 700, color: 'var(--text-primary)' },
  healthBadge: { display: 'inline-flex', alignItems: 'center', gap: 4, fontWeight: 700, whiteSpace: 'nowrap' },
  alertsPopover: {
    position: 'absolute',
    left: 8,
    bottom: 'calc(100% + 6px)',
    width: 460,
    maxWidth: 'calc(100vw / var(--ui-zoom, 1) - 24px)',
    maxHeight: 'calc(70vh / var(--ui-zoom, 1))',
    padding: 12,
    display: 'flex',
    flexDirection: 'column',
    gap: 8,
    zIndex: Z_INDEX.popover,
  },
  alertsHeader: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingBottom: 6, borderBottom: '1px solid var(--border-subtle)' },
  alertsList: { display: 'flex', flexDirection: 'column', gap: 5, maxHeight: 260, overflowY: 'auto' },
  alertItem: { display: 'flex', alignItems: 'center', gap: 8, padding: '6px 9px', backgroundColor: 'var(--surface-sub)', borderLeft: '3px solid var(--status-info)' },
};
