import { useCallback, useEffect, useRef, useState, type FC } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, FileSpreadsheet, FileText, History, Plus, RefreshCw, Search, Trash2 } from 'lucide-react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { RmxModal } from '@/components/RmxModal';
import { VirtualSpacerRow } from '@/components/VirtualSpacerRow';
import { useListVirtualizer } from '@/hooks';
import { opsApi } from '@/services';
import type { CdrRecord, CdrReportItem } from '@/types/vinteo';
import { formatDateTimeVi, formatDuration, getErrorMessage } from '@/utils/formatters';

export interface CdrHistoryViewProps {
  mcuId: string;
  say?: (msg: string, level?: 'info' | 'warn' | 'error') => void;
  refreshSignal?: number;
}

function extractCdr(res: unknown): CdrRecord[] {
  if (Array.isArray(res)) return res as CdrRecord[];
  if (res && typeof res === 'object') {
    const o = res as Record<string, unknown>;
    if (Array.isArray(o.list)) return o.list as CdrRecord[];
    if (Array.isArray(o.records)) return o.records as CdrRecord[];
    if (Array.isArray(o.data)) return o.data as CdrRecord[];
  }
  return [];
}

const defaultTo = () => new Date().toISOString().slice(0, 10);
const defaultFrom = () => new Date(Date.now() - 7 * 86400e3).toISOString().slice(0, 10);

export const CdrHistoryView: FC<CdrHistoryViewProps> = ({ mcuId, say, refreshSignal = 0 }) => {
  const { t } = useTranslation();
  const [tab, setTab] = useState<'records' | 'reports'>('records');
  const [cdrList, setCdrList] = useState<CdrRecord[]>([]);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [from, setFrom] = useState(defaultFrom);
  const [to, setTo] = useState(defaultTo);
  const [limit, setLimit] = useState('200');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // SIP BYE Packet modal
  const [byeModal, setByeModal] = useState<{ id: string; packet: string } | null>(null);
  const [byeLoading, setByeLoading] = useState(false);

  // Server CDR Reports tab
  const [reports, setReports] = useState<CdrReportItem[]>([]);
  const [reportsLoading, setReportsLoading] = useState(false);
  const [reportFormat, setReportFormat] = useState('csv');
  const [deleteReportTarget, setDeleteReportTarget] = useState<CdrReportItem | null>(null);
  const reqSeqRef = useRef(0);

  const {
    containerRef: tableRef,
    isVirtualized,
    handleScroll,
    visibleItems,
    topSpacerHeight,
    bottomSpacerHeight,
    rowHeight,
  } = useListVirtualizer(cdrList, {
    rowHeight: 56,
    threshold: 30,
    resetKey: `${mcuId}:${from}:${to}:${limit}:${debouncedSearch}`,
  });

  const {
    containerRef: repTableRef,
    isVirtualized: repIsVirtualized,
    handleScroll: repHandleScroll,
    visibleItems: repVisibleItems,
    topSpacerHeight: repTopSpacerHeight,
    bottomSpacerHeight: repBottomSpacerHeight,
    rowHeight: repRowHeight,
  } = useListVirtualizer(reports, {
    rowHeight: 44,
    threshold: 30,
    resetKey: `rep:${mcuId}`,
  });

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(t);
  }, [search]);

  const loadRecords = useCallback(
    async (q = debouncedSearch) => {
      if (!mcuId) return;
      if (from && to && from > to) {
        setError(t('admin.cdr.invalidDatesErr'));
        return;
      }
      const seq = ++reqSeqRef.current;
      setLoading(true);
      setError(null);
      try {
        const res = await opsApi.cdr(mcuId, { from, to, search: q.trim(), limit });
        if (seq !== reqSeqRef.current) return;
        setCdrList(extractCdr(res));
      } catch (err) {
        if (seq !== reqSeqRef.current) return;
        setError(getErrorMessage(err, t('admin.cdr.loadLogsErr')));
      } finally {
        if (seq === reqSeqRef.current) setLoading(false);
      }
    },
    [mcuId, from, to, limit, debouncedSearch, t]
  );

  const loadReports = useCallback(async () => {
    if (!mcuId) return;
    setReportsLoading(true);
    setError(null);
    try {
      const list = await opsApi.listCdrReports(mcuId);
      setReports(Array.isArray(list) ? list : []);
    } catch (err) {
      setError(getErrorMessage(err, t('admin.cdr.loadReportsErr')));
    } finally {
      setReportsLoading(false);
    }
  }, [mcuId, t]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (tab === 'records') void loadRecords();
      else void loadReports();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [tab, loadRecords, loadReports, refreshSignal]);

  const openByePacket = async (id: string) => {
    setByeLoading(true);
    setByeModal({ id, packet: t('admin.cdr.byeLoadingText') });
    try {
      const res = await opsApi.getCdrByePacket(mcuId, id);
      setByeModal({ id, packet: res?.packet || t('admin.cdr.byeEmptyText') });
    } catch (err) {
      setByeModal({ id, packet: t('admin.cdr.byeErrorText', { err: getErrorMessage(err) }) });
    } finally {
      setByeLoading(false);
    }
  };

  const createServerReport = async () => {
    if (from && to && from > to) {
      setError(t('admin.cdr.invalidDatesErr'));
      return;
    }
    setError(null);
    try {
      await opsApi.createCdrReport(mcuId, { from, to, format: reportFormat });
      say?.(t('admin.cdr.reportCreatedToast', { format: reportFormat.toUpperCase() }));
      await loadReports();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  const exportCsv = () => {
    const header = [
      t('admin.cdr.csvHeaderTime'),
      t('admin.cdr.csvHeaderConf'),
      t('admin.cdr.csvHeaderEndpoint'),
      t('admin.cdr.csvHeaderProto'),
      t('admin.cdr.csvHeaderDurSec'),
      t('admin.cdr.csvHeaderCause'),
      t('admin.cdr.csvHeaderHangupCode'),
      t('admin.cdr.csvHeaderRes'),
      t('admin.cdr.csvHeaderBitrate'),
      t('admin.cdr.csvHeaderLoss'),
    ];
    const lines = [
      header.join(','),
      ...cdrList.map((r) => {
        const row = r as Record<string, unknown>;
        const rawTs = row.callDate ?? row.eventDate;
        const timeStr =
          typeof rawTs === 'number'
            ? formatDateTimeVi(rawTs < 1e12 ? rawTs * 1000 : rawTs)
            : String(r.startTime || row.date || '');
        const vals = [
          timeStr,
          String(row.conferenceNumber || r.conference || ''),
          String(row.callerName || row.callerNumber || row.participant || row.caller || r.name || ''),
          String(r.protocol || ''),
          String(r.duration ?? ''),
          String(r.disconnectCause || ''),
          String(r.hangupCode ?? ''),
          `${r.txResolution || '—'}/${r.rxResolution || '—'}`,
          `${r.txBitrate ?? '—'}/${r.rxBitrate ?? '—'}`,
          `${r.packetsVideoLostTx ?? 0}/${r.packetsVideoLostRx ?? 0}`,
        ];
        return vals.map((v) => `"${v.replace(/"/g, '""')}"`).join(',');
      }),
    ];
    const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cdr-${mcuId}-${from}_${to}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, flex: 1, minHeight: 0, overflow: 'hidden' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', flexShrink: 0 }}>
        <div className="ops-workbench-tabs">
          <button
            type="button"
            className={`ops-workbench-tab${tab === 'records' ? ' ops-workbench-tab--active' : ''}`}
            onClick={() => setTab('records')}
          >
            <History size={12} /> {t('admin.cdr.tabDiag', { count: cdrList.length })}
          </button>
          <button
            type="button"
            className={`ops-workbench-tab${tab === 'reports' ? ' ops-workbench-tab--active' : ''}`}
            onClick={() => setTab('reports')}
          >
            <FileSpreadsheet size={12} /> {t('admin.cdr.tabReports', { count: reports.length })}
          </button>
        </div>
      </div>

      {error && <div className="ops-error-box" style={{ flexShrink: 0 }}>{error}</div>}

      {/* TAB 1: DIAGNOSTIC CDR RECORDS */}
      {tab === 'records' && (
        <>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', flexShrink: 0 }}>
            <div className="ops-search-box" style={{ flex: 1, minWidth: 220 }}>
              <Search size={13} color="var(--text-dim)" />
              <input
                className="ops-bare-input"
                placeholder={t('admin.cdr.searchPlaceholder')}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void loadRecords(search);
                }}
              />
            </div>
            <input className="ops-input ops-input--sm" type="date" aria-label={t('admin.cdr.fromLabel')} value={from} onChange={(e) => setFrom(e.target.value)} />
            <input className="ops-input ops-input--sm" type="date" aria-label={t('admin.cdr.toLabel')} value={to} onChange={(e) => setTo(e.target.value)} />
            <select
              className="ops-select ops-select--sm"
              aria-label={t('admin.cdr.limitAria')}
              value={limit}
              onChange={(e) => setLimit(e.target.value)}
            >
              <option value="200">{t('admin.cdr.limitRowsOption', { count: 200 })}</option>
              <option value="500">{t('admin.cdr.limitRowsOption', { count: 500 })}</option>
              <option value="1000">{t('admin.cdr.limitRowsOption', { count: 1000 })}</option>
            </select>
            <button type="button" className="ops-btn ops-btn--sm ops-btn--primary" onClick={() => void loadRecords()} disabled={loading}>
              <RefreshCw size={12} className={loading ? 'ops-spin' : ''} /> {t('admin.cdr.lookupBtn')}
            </button>
            <button type="button" className="ops-btn ops-btn--sm" onClick={exportCsv} disabled={cdrList.length === 0}>
              <Download size={12} /> {t('admin.cdr.exportCsvBtn')}
            </button>
          </div>

          <div
            ref={tableRef}
            className="rmx-table-wrap"
            style={{ flex: 1, minHeight: 180, overflow: 'auto' }}
            onScroll={isVirtualized ? handleScroll : undefined}
          >
            <table className="rmx-table rmx-grid rmx-table--vrow-56">
              <thead>
                <tr>
                  <th>{t('admin.cdr.colTime')}</th>
                  <th>{t('admin.cdr.colRoom')}</th>
                  <th>{t('admin.cdr.colEndpoint')}</th>
                  <th>{t('admin.cdr.colProtocol')}</th>
                  <th>{t('admin.cdr.colDuration')}</th>
                  <th>{t('admin.cdr.colCauseCode')}</th>
                  <th>{t('admin.cdr.colTxRxVideo')}</th>
                  <th>{t('admin.cdr.colPacketLoss')}</th>
                  <th style={{ textAlign: 'right' }}>{t('admin.cdr.colSipBye')}</th>
                </tr>
              </thead>
              <tbody>
                {cdrList.length === 0 ? (
                  <tr>
                    <td colSpan={9} style={{ padding: '24px 14px', textAlign: 'center', color: 'var(--text-muted)' }}>
                      {loading ? t('admin.cdr.loadingLogs') : t('admin.cdr.emptyLogs')}
                    </td>
                  </tr>
                ) : (
                  <>
                    <VirtualSpacerRow height={topSpacerHeight} colSpan={9} rowHeight={rowHeight} />
                    {visibleItems.map((r, idx) => {
                      const row = r as Record<string, unknown>;
                      const rawTs = row.callDate ?? row.eventDate;
                      const timeStr =
                        typeof rawTs === 'number'
                          ? formatDateTimeVi(rawTs < 1e12 ? rawTs * 1000 : rawTs)
                          : String(r.startTime || row.date || '—');
                      const lostTx = Number(r.packetsVideoLostTx ?? 0);
                      const lostRx = Number(r.packetsVideoLostRx ?? 0);
                      const hasLoss = lostTx > 0 || lostRx > 0;
                      const id = r.id != null ? String(r.id) : null;
                      return (
                        <tr key={id ?? idx}>
                          <td className="ops-mono" style={{ fontSize: 11 }}>{timeStr}</td>
                          <td style={{ fontWeight: 700 }}>{String(row.conferenceNumber || r.conference || '—')}</td>
                          <td>{String(row.callerName || row.callerNumber || row.participant || row.caller || r.name || '—')}</td>
                          <td className="ops-mono">{String(r.protocol || '—')}</td>
                          <td className="ops-mono ops-tabular">{r.duration != null ? formatDuration(Number(r.duration)) : '—'}</td>
                          <td style={{ fontSize: 11 }}>
                            <span>{r.disconnectCause || t('admin.cdr.defaultCause')}</span>
                            {r.hangupCode != null && (
                              <span className="ops-badge" style={{ marginLeft: 5 }}>
                                #{r.hangupCode}
                              </span>
                            )}
                          </td>
                          <td className="ops-mono" style={{ fontSize: 10.5 }}>
                            <div>
                              {r.txResolution || '—'} / {r.rxResolution || '—'}
                            </div>
                            <div style={{ color: 'var(--text-muted)' }}>
                              {r.txBitrate ?? '—'} / {r.rxBitrate ?? '—'} kbps
                            </div>
                          </td>
                          <td className="ops-mono" style={{ fontSize: 11, color: hasLoss ? 'var(--status-danger)' : 'var(--text-muted)' }}>
                            {lostTx} / {lostRx}
                          </td>
                          <td style={{ textAlign: 'right' }}>
                            {id ? (
                              <button
                                type="button"
                                className="ops-btn ops-btn--xs"
                                title={t('admin.cdr.inspectTitle')}
                                onClick={() => void openByePacket(id)}
                              >
                                <FileText size={11} /> {t('admin.cdr.byeBtnLabel')}
                              </button>
                            ) : (
                              '—'
                            )}
                          </td>
                        </tr>
                      );
                    })}
                    <VirtualSpacerRow height={bottomSpacerHeight} colSpan={9} rowHeight={rowHeight} />
                  </>
                )}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* TAB 2: SERVER CDR REPORTS */}
      {tab === 'reports' && (
        <>
          <div className="ops-subpanel" style={{ padding: 10, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', flexShrink: 0 }}>
            <input className="ops-input ops-input--sm" type="date" aria-label={t('admin.cdr.repFromAria')} value={from} onChange={(e) => setFrom(e.target.value)} />
            <input className="ops-input ops-input--sm" type="date" aria-label={t('admin.cdr.repToAria')} value={to} onChange={(e) => setTo(e.target.value)} />
            <select className="ops-select ops-select--sm" aria-label={t('admin.cdr.repFormatAria')} value={reportFormat} onChange={(e) => setReportFormat(e.target.value)}>
              <option value="csv">CSV</option>
              <option value="xlsx">{t('admin.cdr.repExcelOption')}</option>
              <option value="pdf">PDF</option>
            </select>
            <button type="button" className="ops-btn ops-btn--sm ops-btn--primary" onClick={() => void createServerReport()}>
              <Plus size={12} /> {t('admin.cdr.repCreateBtn')}
            </button>
            <button type="button" className="ops-btn ops-btn--sm" disabled={reportsLoading} onClick={() => void loadReports()}>
              <RefreshCw size={12} className={reportsLoading ? 'ops-spin' : ''} /> {t('common.refresh')}
            </button>
          </div>

          <div
            ref={repTableRef}
            className="rmx-table-wrap"
            style={{ flex: 1, minHeight: 180, overflow: 'auto' }}
            onScroll={repIsVirtualized ? repHandleScroll : undefined}
          >
            <table className="rmx-table rmx-grid rmx-table--vrow-44">
              <thead>
                <tr>
                  <th>{t('admin.cdr.repColName')}</th>
                  <th>{t('admin.cdr.repColFormat')}</th>
                  <th>{t('admin.cdr.repColRange')}</th>
                  <th>{t('admin.cdr.repColStatus')}</th>
                  <th style={{ width: 120, textAlign: 'right' }}>{t('admin.cdr.repColActions')}</th>
                </tr>
              </thead>
              <tbody>
                {reports.length === 0 ? (
                  <tr>
                    <td colSpan={5} style={{ padding: 20, textAlign: 'center', color: 'var(--text-muted)' }}>
                      {reportsLoading ? t('common.loading') : t('admin.cdr.repEmpty')}
                    </td>
                  </tr>
                ) : (
                  <>
                    <VirtualSpacerRow height={repTopSpacerHeight} colSpan={5} rowHeight={repRowHeight} />
                    {repVisibleItems.map((rep) => (
                      <tr key={rep.id}>
                        <td style={{ fontWeight: 600 }}>{rep.name || t('admin.cdr.repDefaultName', { id: rep.id })}</td>
                        <td className="ops-mono">{(rep.format || 'csv').toUpperCase()}</td>
                        <td className="ops-mono" style={{ fontSize: 11 }}>
                          {rep.from || '—'} → {rep.to || '—'}
                        </td>
                        <td>
                          <span className="ops-badge ops-badge--emerald">{rep.status || t('admin.cdr.repDefaultStatus')}</span>
                        </td>
                        <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                          <div style={{ display: 'inline-flex', gap: 4 }}>
                            <a
                              className="ops-btn ops-btn--xs ops-btn--sky-soft"
                              style={{ textDecoration: 'none' }}
                              href={opsApi.cdrReportDownloadUrl(mcuId, rep.id)}
                              download
                            >
                              <Download size={11} /> {t('admin.cdr.repDownloadBtn')}
                            </a>
                            <button
                              type="button"
                              className="ops-btn ops-btn--xs ops-btn--red-soft"
                              aria-label={t('admin.cdr.repDeleteAria', { name: rep.name || rep.id })}
                              onClick={() => setDeleteReportTarget(rep)}
                            >
                              <Trash2 size={11} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                    <VirtualSpacerRow height={repBottomSpacerHeight} colSpan={5} rowHeight={repRowHeight} />
                  </>
                )}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* SIP BYE Packet Viewer Modal */}
      {byeModal && (
        <RmxModal
          title={t('admin.cdr.byeModalTitle', { id: byeModal.id })}
          ariaLabel={t('admin.cdr.byeModalAria')}
          width={620}
          closeOnBackdrop
          onClose={() => setByeModal(null)}
          bodyStyle={{ padding: 12 }}
        >
          <pre
            className="ops-mono"
            style={{
              margin: 0,
              padding: 12,
              backgroundColor: 'var(--surface-stage)',
              border: '1px solid var(--border-default)',
              fontSize: 11,
              lineHeight: 1.5,
              whiteSpace: 'pre-wrap',
              maxHeight: 360,
              overflow: 'auto',
            }}
          >
            {byeLoading ? t('common.loading') : byeModal.packet}
          </pre>
        </RmxModal>
      )}

      {deleteReportTarget && (
        <ConfirmDialog
          title={t('admin.cdr.repDeleteTitle')}
          message={t('admin.cdr.repDeleteMsg', { name: deleteReportTarget.name || deleteReportTarget.id })}
          confirmLabel={t('admin.cdr.repDeleteConfirmBtn')}
          danger
          onCancel={() => setDeleteReportTarget(null)}
          onConfirm={async () => {
            const target = deleteReportTarget;
            setDeleteReportTarget(null);
            try {
              await opsApi.deleteCdrReport(mcuId, target.id);
              say?.(t('admin.cdr.repDeletedToast', { name: target.name || target.id }));
              await loadReports();
            } catch (err) {
              setError(getErrorMessage(err));
            }
          }}
        />
      )}
    </div>
  );
};

export default CdrHistoryView;
