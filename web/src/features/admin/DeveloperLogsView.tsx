import type { FC } from 'react';
import { Code2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { VirtualSpacerRow } from '@/components/VirtualSpacerRow';
import { useListVirtualizer } from '@/hooks';
import { getIntlLocale } from '@/i18n';
import { useDeveloperLogsQuery } from '@/queries';

export const DeveloperLogsView: FC = () => {
  const { t } = useTranslation();
  const { data = [] } = useDeveloperLogsQuery(150);

  const {
    containerRef: tableRef,
    isVirtualized,
    handleScroll,
    visibleItems,
    topSpacerHeight,
    bottomSpacerHeight,
    rowHeight,
  } = useListVirtualizer(data, { rowHeight: 44, threshold: 30, resetKey: 'dev-logs' });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, flex: 1, minHeight: 0 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: 13 }}>
          <Code2 size={14} color="var(--icon-indigo)" />
          {t('admin.developerLogs.title')}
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
              <th style={{ width: 145 }}>{t('admin.developerLogs.colTime')}</th>
              <th style={{ width: 95 }}>{t('admin.developerLogs.colSource')}</th>
              <th style={{ width: 70 }}>{t('admin.developerLogs.colMethod')}</th>
              <th style={{ width: 190 }}>{t('admin.developerLogs.colPath')}</th>
              <th style={{ width: 70 }}>{t('admin.developerLogs.colStatus')}</th>
              <th style={{ width: 80 }}>{t('admin.developerLogs.colLatency')}</th>
              <th>{t('admin.developerLogs.colMessage')}</th>
            </tr>
          </thead>
          <tbody>
            {data.length === 0 ? (
              <tr>
                <td colSpan={7} style={{ padding: 16, textAlign: 'center', color: 'var(--text-muted)' }}>
                  {t('admin.developerLogs.empty')}
                </td>
              </tr>
            ) : (
              <>
                <VirtualSpacerRow height={topSpacerHeight} colSpan={7} rowHeight={rowHeight} />
                {visibleItems.map((row) => (
                  <tr key={row.id}>
                    <td className="ops-mono" style={{ fontSize: 11 }}>{new Date(row.ts).toLocaleString(getIntlLocale())}</td>
                    <td><span className="ops-badge ops-badge--sky">{row.source}</span></td>
                    <td className="ops-mono" style={{ fontWeight: 700 }}>{row.method}</td>
                    <td className="ops-mono" style={{ fontSize: 11 }}>{row.path}</td>
                    <td className="ops-mono" style={{ color: row.status >= 400 ? 'var(--crit)' : 'var(--ok)', fontWeight: 700 }}>{row.status}</td>
                    <td className="ops-mono">{row.durationMs}ms</td>
                    <td style={{ color: 'var(--text-secondary)' }}>{row.message || '—'}</td>
                  </tr>
                ))}
                <VirtualSpacerRow height={bottomSpacerHeight} colSpan={7} rowHeight={rowHeight} />
              </>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default DeveloperLogsView;
