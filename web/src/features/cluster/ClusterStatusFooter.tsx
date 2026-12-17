import { memo, useEffect, useRef, useState, type FC } from 'react';
import { AlertTriangle, CheckCircle2, Wifi, WifiOff, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { translateLicenseBucket } from '@/i18n';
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
    <footer className="h-[var(--footer-h)] bg-[var(--surface-sub)] border-t border-[var(--border-default)] px-2 flex items-center justify-between gap-2.5 text-[11px] relative z-[var(--z-footer)] select-none whitespace-nowrap">
      <div className="flex items-center gap-2.5 min-w-0">
        <span
          className="inline-flex items-center gap-1 whitespace-nowrap"
          title={online ? t('cluster.footerBackendOk') : t('cluster.footerBackendDown')}
          aria-label={online ? t('cluster.footerBackendOk') : t('cluster.footerBackendDown')}
        >
          {online ? <Wifi size={12} color="var(--text-success)" /> : <WifiOff size={12} color="var(--status-danger)" />}
        </span>
      </div>

      <div className="flex items-center gap-2.5 min-w-0">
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

        <div ref={licenseWrapRef} className="relative inline-flex items-center">
          <button
            type="button"
            className="inline-flex items-center gap-[5px] whitespace-nowrap border-0 bg-transparent px-0.5 cursor-pointer text-inherit"
            title={licenseTooltip}
            onClick={() => setShowLicense((v) => !v)}
          >
            <span className="text-[var(--text-muted)] text-[10.5px] font-semibold">{primaryLabel}</span>
            {activeBuckets.length > 1 ? (
              <span className="ops-mono ops-tabular inline-flex gap-1.5 text-[10px] font-bold text-[var(--text-primary)]">
                {activeBuckets.map((b) => (
                  <span
                    key={b.key}
                    className="px-[5px] h-[15px] leading-[14px] border border-[var(--border-default)] bg-[var(--surface-panel)] rounded-[2px]"
                  >
                    {translateLicenseBucket(b.key, b.label)} {b.used}/{b.total}
                  </span>
                ))}
              </span>
            ) : (
              <div className="relative w-[72px] h-[15px] border border-[var(--border-default)] bg-[var(--surface-panel)] overflow-hidden flex items-center justify-center">
                <div
                  className="absolute left-0 top-0 bottom-0 opacity-[0.28]"
                  style={{ width: `${pct}%`, backgroundColor: gaugeColor }}
                />
                <span className="ops-mono ops-tabular relative z-[1] text-[10px] font-bold text-[var(--text-primary)]">
                  {effUsed} / {effTotal || '—'}
                </span>
              </div>
            )}
          </button>
          {showLicense && (
            <div className="ops-popover !absolute right-0 bottom-[calc(100%+8px)] w-[310px] max-w-[calc(100vw/var(--ui-zoom,1)-24px)] !p-3 flex flex-col gap-2 z-[var(--z-popover)]">
              <div className="flex items-center justify-between pb-1.5 border-b border-[var(--border-subtle)]">
                <span className="font-bold text-xs">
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
          className="inline-flex items-center gap-1 font-bold whitespace-nowrap"
          style={{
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
