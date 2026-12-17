import { memo, useEffect, useRef, useState, type CSSProperties, type FC } from 'react';
import { AlertTriangle, CheckCircle2, Wifi, WifiOff, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { translateLicenseBucket } from '@/i18n';
import { Z_INDEX } from '@/styles/zIndex';
import type { VinteoLicenseSummary } from '@/types/vinteo';
import { formatTimeVi } from '@/utils/formatters';

export interface ClusterStatusFooterProps {
  online: boolean;
  portUsed?: number;
  portTotal?: number;
  licenseSummary?: VinteoLicenseSummary | null;
  mcuOk?: boolean;
  cpuPct?: number | null;
}

const ClusterStatusFooterComponent: FC<ClusterStatusFooterProps> = ({
  online,
  portUsed = 0,
  portTotal = 0,
  licenseSummary = null,
  mcuOk = true,
  cpuPct = null,
}) => {
  const { t } = useTranslation();
  const [showLicense, setShowLicense] = useState(false);
  const licenseWrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!showLicense) return;
    const onDown = (e: MouseEvent) => {
      if (licenseWrapRef.current && e.target instanceof Node && !licenseWrapRef.current.contains(e.target)) {
        setShowLicense(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowLicense(false);
      }
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [showLicense]);

  const effUsed = licenseSummary ? licenseSummary.totalUsed : portUsed;
  const effTotal = licenseSummary ? licenseSummary.totalLimit : portTotal;
  const pct = effTotal > 0 ? Math.min(100, Math.round((effUsed / effTotal) * 100)) : 0;
  const gaugeColor = pct > 85 ? 'var(--status-danger)' : pct > 65 ? 'var(--status-warning)' : 'var(--accent-primary)';
  const activeBuckets = licenseSummary?.buckets || [];
  const primaryLabel =
    activeBuckets.length === 1
      ? `${translateLicenseBucket(activeBuckets[0].key, activeBuckets[0].label)}:`
      : activeBuckets.length > 1
        ? t('cluster.footerLicenseLabel')
        : t('cluster.footerPortLabel');
  const licenseDetail =
    activeBuckets.map((b) => `${translateLicenseBucket(b.key, b.label)}: ${b.used}/${b.total}`).join(' · ') || `${effUsed}/${effTotal}`;
  const licenseTooltip = licenseSummary
    ? t('cluster.footerLicenseTooltip', {
        type: licenseSummary.type,
        detail: licenseDetail,
        online: licenseSummary.onlineParticipants,
      })
    : t('cluster.footerLicenseFallbackTitle');

  return (
    <footer style={styles.footer}>
      <div style={styles.zone}>
        <span
          style={styles.connBadge}
          title={online ? t('cluster.footerBackendOk') : t('cluster.footerBackendDown')}
          aria-label={online ? t('cluster.footerBackendOk') : t('cluster.footerBackendDown')}
        >
          {online ? <Wifi size={12} color="var(--text-success)" /> : <WifiOff size={12} color="var(--status-danger)" />}
        </span>
      </div>

      <div style={styles.zone}>
        {cpuPct != null && (
          <span
            className="ops-mono ops-tabular"
            style={{
              fontSize: 10.5,
              fontWeight: 700,
              padding: '0 6px',
              border: '1px solid var(--border-subtle)',
              color: cpuPct > 85 ? 'var(--badge-red-text)' : cpuPct > 65 ? 'var(--badge-amber-text)' : 'var(--text-primary)',
            }}
            title={t('cluster.footerCpuTitle')}
          >
            CPU {cpuPct}%
          </span>
        )}

        <div ref={licenseWrapRef} style={{ position: 'relative', display: 'inline-flex', alignItems: 'center' }}>
          <button
            type="button"
            style={styles.portBtn}
            title={licenseTooltip}
            onClick={() => setShowLicense((v) => !v)}
          >
            <span style={{ color: 'var(--text-muted)', fontSize: 10.5, fontWeight: 600 }}>{primaryLabel}</span>
            {activeBuckets.length > 1 ? (
              <span className="ops-mono ops-tabular" style={{ display: 'inline-flex', gap: 6, fontSize: 10, fontWeight: 700, color: 'var(--text-primary)' }}>
                {activeBuckets.map((b) => (
                  <span key={b.key} style={styles.bucketChip}>
                    {translateLicenseBucket(b.key, b.label)} {b.used}/{b.total}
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
          {showLicense && (
            <div className="ops-popover" style={styles.licensePopover}>
              <div style={styles.alertsHeader}>
                <span style={{ fontWeight: 700, fontSize: 12 }}>
                  {t('cluster.footerLicensePopoverTitle')}
                </span>
                <button type="button" className="ops-btn ops-btn--xs ops-btn--ghost" onClick={() => setShowLicense(false)} aria-label={t('common.close')}>
                  <X size={12} />
                </button>
              </div>
              {licenseSummary ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--text-muted)' }}>
                    <span>
                      {t('cluster.footerLicenseType')}{' '}
                      <strong style={{ color: 'var(--text-primary)', textTransform: 'uppercase' }}>
                        {licenseSummary.type}
                      </strong>
                    </span>
                    <span>
                      {t('cluster.footerOnlineCount')}{' '}
                      <strong className="ops-mono" style={{ color: 'var(--text-primary)' }}>
                        {licenseSummary.onlineParticipants}
                      </strong>
                    </span>
                  </div>
                  {activeBuckets.length === 0 ? (
                    <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{t('cluster.footerNoBuckets')}</div>
                  ) : (
                    activeBuckets.map((b) => {
                      const bpct = b.total > 0 ? Math.min(100, Math.round((b.used / b.total) * 100)) : 0;
                      const bcolor =
                        bpct > 85 ? 'var(--status-danger)' : bpct > 65 ? 'var(--status-warning)' : 'var(--accent-primary)';
                      return (
                        <div key={b.key} style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5 }}>
                            <span style={{ fontWeight: 600 }}>{translateLicenseBucket(b.key, b.label)}</span>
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
                    {t('cluster.footerUpdatedAt', { time: formatTimeVi(licenseSummary.updatedAt) })}
                  </div>
                </div>
              ) : (
                <div style={{ padding: '10px 4px', fontSize: 11.5, color: 'var(--text-muted)' }}>
                  {t('cluster.footerNoMcu')}
                </div>
              )}
            </div>
          )}
        </div>

        <span
          style={{
            ...styles.healthBadge,
            color: !online || !mcuOk ? 'var(--badge-red-text)' : pct > 85 ? 'var(--badge-amber-text)' : 'var(--text-success)',
          }}
        >
          {!online || !mcuOk ? (
            <>
              <AlertTriangle size={11} /> {t('cluster.footerHealthWarn')}
            </>
          ) : (
            <>
              <CheckCircle2 size={11} /> {t('cluster.footerHealthOk')}
            </>
          )}
        </span>
      </div>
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
    whiteSpace: 'nowrap',
  },
  zone: { display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 },
  connBadge: { display: 'inline-flex', alignItems: 'center', gap: 4, whiteSpace: 'nowrap' },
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
    right: 0,
    bottom: 'calc(100% + 8px)',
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
  alertsHeader: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingBottom: 6, borderBottom: '1px solid var(--border-subtle)' },
};
