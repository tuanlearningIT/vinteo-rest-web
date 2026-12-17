import type { FC } from 'react';
import { ShieldAlert } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { VirtualSpacerRow } from '@/components/VirtualSpacerRow';
import { useListVirtualizer } from '@/hooks';
import { getIntlLocale } from '@/i18n';
import { useSecurityLogsQuery } from '@/queries';

export const SecurityLogsView: FC = () => {
  const { t } = useTranslation();
  const { data = [] } = useSecurityLogsQuery(150);

  const {
    containerRef: tableRef,
    isVirtualized,
    handleScroll,
    visibleItems,
    topSpacerHeight,
    bottomSpacerHeight,
    rowHeight,
  } = useListVirtualizer(data, { rowHeight: 44, threshold: 30, resetKey: 'sec-logs' });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, flex: 1, minHeight: 0 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: 13 }}>
          <ShieldAlert size={14} color="var(--status-warning-end)" />
          {t('admin.securityLogs.title')}
        </span>
      </div>
      <div
        ref={tableRef}
        className="rmx-table-wrap"
        style={{ flex: 1, minHeight: 180, overflow: 'auto' }}
        onScroll={isVirtualized ? handleScroll : undefined}
      >
        <table className="rmx-table rmx-grid rmx-table--vrow-44">
          <thead>
            <tr>
              <th style={{ width: 145 }}>{t('admin.securityLogs.colTime')}</th>
              <th style={{ width: 90 }}>{t('admin.securityLogs.colSeverity')}</th>
              <th style={{ width: 120 }}>{t('admin.securityLogs.colActor')}</th>
              <th style={{ width: 115 }}>{t('admin.securityLogs.colIp')}</th>
              <th style={{ width: 150 }}>{t('admin.securityLogs.colEvent')}</th>
              <th>{t('admin.securityLogs.colDetails')}</th>
            </tr>
          </thead>
          <tbody>
            {data.length === 0 ? (
              <tr>
                <td colSpan={6} style={{ padding: 16, textAlign: 'center', color: 'var(--text-muted)' }}>
                  {t('admin.securityLogs.empty')}
                </td>
              </tr>
            ) : (
              <>
                <VirtualSpacerRow height={topSpacerHeight} colSpan={6} rowHeight={rowHeight} />
                {visibleItems.map((row) => (
                  <tr key={row.id}>
                    <td className="ops-mono" style={{ fontSize: 11 }}>{new Date(row.ts).toLocaleString(getIntlLocale())}</td>
                    <td>
                      <span className={`ops-badge ${row.severity === 'critical' ? 'ops-badge--red' : row.severity === 'warn' ? 'ops-badge--amber' : 'ops-badge--sky'}`}>
                        {row.severity === 'critical'
                          ? t('admin.securityLogs.sevCritical')
                          : row.severity === 'warn'
                            ? t('admin.securityLogs.sevWarn')
                            : t('admin.securityLogs.sevInfo')}
                      </span>
                    </td>
                    <td style={{ fontWeight: 600 }}>{row.actor}</td>
                    <td className="ops-mono" style={{ fontSize: 11 }}>{row.ip}</td>
                    <td className="ops-mono" style={{ fontSize: 11 }}>{row.event}</td>
                    <td style={{ color: 'var(--text-secondary)' }}>{row.detail || '—'}</td>
                  </tr>
                ))}
                <VirtualSpacerRow height={bottomSpacerHeight} colSpan={6} rowHeight={rowHeight} />
              </>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default SecurityLogsView;
