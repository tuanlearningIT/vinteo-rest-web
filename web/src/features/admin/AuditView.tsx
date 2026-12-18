import { useEffect, useState, type FC } from 'react';
import { Search } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { VirtualSpacerRow } from '@/components/VirtualSpacerRow';
import { useListVirtualizer } from '@/hooks';
import { useAuditQuery } from '@/queries';
import { formatDateTimeVi, getErrorMessage } from '@/utils/formatters';

export const AuditView: FC = () => {
  const { t } = useTranslation();
  const [search, setSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');

  useEffect(() => {
    const timer = window.setTimeout(() => setAppliedSearch(search.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  const {
    data: auditList = [],
    isLoading,
    isFetching,
    error: queryError,
    refetch,
  } = useAuditQuery(200, appliedSearch, true);

  const error = queryError ? getErrorMessage(queryError, t('admin.audit.loadError')) : null;
  const loading = isLoading || isFetching;

  const {
    containerRef: tableRef,
    isVirtualized,
    handleScroll,
    visibleItems,
    topSpacerHeight,
    bottomSpacerHeight,
    rowHeight,
  } = useListVirtualizer(auditList, { rowHeight: 44, threshold: 80, resetKey: appliedSearch });

  const triggerImmediateSearch = () => {
    const trimmed = search.trim();
    if (trimmed !== appliedSearch) {
      setAppliedSearch(trimmed);
    } else {
      void refetch();
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, flex: 1, minHeight: 0 }}>
      {error && <div className="ops-error-box">{error}</div>}
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <input
          className="ops-input ops-input--sm"
          style={{ flex: '1 1 180px', maxWidth: 280, minWidth: 0 }}
          placeholder={t('admin.audit.searchPlaceholder')}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') triggerImmediateSearch();
          }}
        />
        <button
          type="button"
          className="ops-btn ops-btn--sm"
          onClick={triggerImmediateSearch}
          disabled={loading}
        >
          <Search size={11} color="var(--icon-sky)" /> {t('admin.audit.searchBtn')}
        </button>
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
              <th>{t('admin.audit.colTime')}</th>
              <th>{t('admin.audit.colUser')}</th>
              <th>{t('admin.audit.colAction')}</th>
              <th>{t('admin.audit.colTarget')}</th>
              <th>{t('admin.audit.colDetails')}</th>
            </tr>
          </thead>
          <tbody>
            {auditList.length === 0 ? (
              <tr>
                <td colSpan={5} style={{ padding: '20px 12px', textAlign: 'center', color: 'var(--text-muted)' }}>
                  {loading ? t('common.loading') : t('admin.audit.empty')}
                </td>
              </tr>
            ) : (
              <>
                <VirtualSpacerRow height={topSpacerHeight} colSpan={5} rowHeight={rowHeight} />
                {visibleItems.map((a, idx) => (
                  <tr key={`${a.ts}_${idx}`}>
                    <td className="ops-mono" style={{ whiteSpace: 'nowrap' }}>{formatDateTimeVi(a.ts)}</td>
                    <td style={{ fontWeight: 600 }}>{a.user || t('common.system')}</td>
                    <td className="ops-mono">{a.action}</td>
                    <td className="ops-mono" style={{ fontSize: 10.5, color: 'var(--text-secondary)' }}>
                      {a.mcu ? `${a.mcu}${a.conf ? ` / ${a.conf}` : ''}` : '—'}
                    </td>
                    <td className="ops-mono" style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
                      {a.detail ? JSON.stringify(a.detail) : '—'}
                    </td>
                  </tr>
                ))}
                <VirtualSpacerRow height={bottomSpacerHeight} colSpan={5} rowHeight={rowHeight} />
              </>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default AuditView;
