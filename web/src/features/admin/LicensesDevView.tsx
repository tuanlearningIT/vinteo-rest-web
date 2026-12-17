import type { FC } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Key, RefreshCw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { translateLicenseBucket } from '@/i18n';
import { queryKeys } from '@/queries';
import { opsApi } from '@/services';
import type { VinteoLicenseSummary } from '@/types/vinteo';

export const LicensesDevView: FC<{ mcuId: string }> = ({ mcuId }) => {
  const { t } = useTranslation();
  const { data, isFetching, refetch } = useQuery({
    queryKey: queryKeys.licenses(mcuId),
    queryFn: async () => (await opsApi.licenses(mcuId)) as unknown as VinteoLicenseSummary,
    enabled: !!mcuId,
  });

  const buckets = data?.buckets || [];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, flex: 1, minHeight: 0 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: 13 }}>
          <Key size={14} color="var(--text-accent)" />
          {t('admin.licensesView.title', { mcu: mcuId || '—' })}
        </span>
        <button type="button" className="ops-btn ops-btn--sm" onClick={() => void refetch()} disabled={isFetching}>
          <RefreshCw size={12} className={isFetching ? 'ops-spin' : ''} /> {t('common.refresh')}
        </button>
      </div>

      {data && (
        <div className="ops-subpanel" style={{ padding: 10, display: 'flex', gap: 18, fontSize: 12 }}>
          <span>{t('admin.licensesView.typeLabel')} <b>{data.type || 'Vinteo Standard'}</b></span>
          <span>{t('admin.licensesView.usedLabel')} <b className="ops-mono">{data.totalUsed ?? 0} / {data.totalLimit || '—'}</b></span>
          <span>{t('admin.licensesView.onlineLabel')} <b className="ops-mono">{data.onlineParticipants ?? 0}</b></span>
        </div>
      )}

      <div className="rmx-table-wrap" style={{ flex: 1, minHeight: 180, overflow: 'auto' }}>
        <table className="rmx-table rmx-grid">
          <thead>
            <tr>
              <th>{t('admin.licensesView.colBucket')}</th>
              <th>{t('admin.licensesView.colUsed')}</th>
              <th>{t('admin.licensesView.colLimit')}</th>
              <th>{t('admin.licensesView.colRatio')}</th>
            </tr>
          </thead>
          <tbody>
            {buckets.length === 0 ? (
              <tr>
                <td colSpan={4} style={{ padding: 16, textAlign: 'center', color: 'var(--text-muted)' }}>
                  {t('admin.licensesView.empty')}
                </td>
              </tr>
            ) : (
              buckets.map((b) => {
                const pct = b.total > 0 ? Math.round((b.used / b.total) * 100) : 0;
                return (
                  <tr key={b.key}>
                    <td style={{ fontWeight: 700 }}>{translateLicenseBucket(b.key, b.label)}</td>
                    <td className="ops-mono">{b.used}</td>
                    <td className="ops-mono">{b.total}</td>
                    <td className="ops-mono">{pct}%</td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default LicensesDevView;
