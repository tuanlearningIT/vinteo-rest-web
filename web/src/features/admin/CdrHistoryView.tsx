import { useCallback, useEffect, useRef, useState, type FC } from 'react';
import { Download, FileSpreadsheet, FileText, History, Plus, RefreshCw, Search, Trash2 } from 'lucide-react';
import { RmxModal } from '@/components/RmxModal';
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
  const [tab, setTab] = useState<'records' | 'reports'>('records');
  const [cdrList, setCdrList] = useState<CdrRecord[]>([]);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [from, setFrom] = useState(defaultFrom);
  const [to, setTo] = useState(defaultTo);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // SIP BYE Packet modal
  const [byeModal, setByeModal] = useState<{ id: string; packet: string } | null>(null);
  const [byeLoading, setByeLoading] = useState(false);

  // Server CDR Reports tab
  const [reports, setReports] = useState<CdrReportItem[]>([]);
  const [reportsLoading, setReportsLoading] = useState(false);
  const [reportFormat, setReportFormat] = useState('csv');
  const reqSeqRef = useRef(0);

  const {
    containerRef: tableRef,
    isVirtualized,
    handleScroll,
    visibleItems,
    topSpacerHeight,
    bottomSpacerHeight,
  } = useListVirtualizer(cdrList, {
    rowHeight: 38,
    threshold: 80,
    resetKey: `${mcuId}:${from}:${to}:${debouncedSearch}`,
  });

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(t);
  }, [search]);

  const loadRecords = useCallback(
    async (q = debouncedSearch) => {
      if (!mcuId) return;
      if (from && to && from > to) {
        setError('Ngày bắt đầu không được lớn hơn ngày kết thúc');
        return;
      }
      const seq = ++reqSeqRef.current;
      setLoading(true);
      setError(null);
      try {
        const res = await opsApi.cdr(mcuId, { from, to, search: q.trim(), limit: '200' });
        if (seq !== reqSeqRef.current) return;
        setCdrList(extractCdr(res));
      } catch (err) {
        if (seq !== reqSeqRef.current) return;
        setError(getErrorMessage(err, 'Không tải được lịch sử cuộc gọi (CDR)'));
      } finally {
        if (seq === reqSeqRef.current) setLoading(false);
      }
    },
    [mcuId, from, to, debouncedSearch]
  );

  const loadReports = useCallback(async () => {
    if (!mcuId) return;
    setReportsLoading(true);
    setError(null);
    try {
      const list = await opsApi.listCdrReports(mcuId);
      setReports(Array.isArray(list) ? list : []);
    } catch (err) {
      setError(getErrorMessage(err, 'Không tải được báo cáo CDR server'));
    } finally {
      setReportsLoading(false);
    }
  }, [mcuId]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      if (tab === 'records') void loadRecords();
      else void loadReports();
    }, 0);
    return () => window.clearTimeout(t);
  }, [tab, loadRecords, loadReports, refreshSignal]);

  const openByePacket = async (id: string) => {
    setByeLoading(true);
    setByeModal({ id, packet: 'Đang tải gói tin SIP BYE...' });
    try {
      const res = await opsApi.getCdrByePacket(mcuId, id);
      setByeModal({ id, packet: res?.packet || 'Không có dữ liệu SIP BYE.' });
    } catch (err) {
      setByeModal({ id, packet: `Lỗi tải SIP BYE: ${getErrorMessage(err)}` });
    } finally {
      setByeLoading(false);
    }
  };

  const createServerReport = async () => {
    setError(null);
    try {
      await opsApi.createCdrReport(mcuId, { from, to, format: reportFormat });
      say?.(`Đã tạo báo cáo CDR (${reportFormat.toUpperCase()}) trên MCU Vinteo`);
      await loadReports();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  const exportCsv = () => {
    const header = [
      'Thời gian',
      'Hội nghị',
      'Điểm cầu',
      'Giao thức',
      'Thời lượng (s)',
      'Nguyên nhân ngắt',
      'Hangup Code',
      'TX/RX Res',
      'TX/RX Bitrate',
      'Mất gói Video TX/RX',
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
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, flex: 1, minHeight: 0 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
        <div className="ops-workbench-tabs">
          <button
            type="button"
            className={`ops-workbench-tab${tab === 'records' ? ' ops-workbench-tab--active' : ''}`}
            onClick={() => setTab('records')}
          >
            <History size={12} /> Lịch sử cuộc gọi Chẩn đoán ({cdrList.length})
          </button>
          <button
            type="button"
            className={`ops-workbench-tab${tab === 'reports' ? ' ops-workbench-tab--active' : ''}`}
            onClick={() => setTab('reports')}
          >
            <FileSpreadsheet size={12} /> Báo cáo CDR Server ({reports.length})
          </button>
        </div>
      </div>

      {error && <div className="ops-error-box">{error}</div>}

      {/* TAB 1: DIAGNOSTIC CDR RECORDS */}
      {tab === 'records' && (
        <>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <div className="ops-search-box" style={{ flex: 1, minWidth: 220 }}>
              <Search size={13} color="var(--text-dim)" />
              <input
                className="ops-bare-input"
                placeholder="Tìm tên phòng họp, điểm cầu trong lịch sử CDR..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void loadRecords(search);
                }}
              />
            </div>
            <input className="ops-input ops-input--sm" type="date" aria-label="Từ ngày" value={from} onChange={(e) => setFrom(e.target.value)} />
            <input className="ops-input ops-input--sm" type="date" aria-label="Đến ngày" value={to} onChange={(e) => setTo(e.target.value)} />
            <button type="button" className="ops-btn ops-btn--sm ops-btn--primary" onClick={() => void loadRecords()} disabled={loading}>
              <RefreshCw size={12} className={loading ? 'ops-spin' : ''} /> Tra cứu
            </button>
            <button type="button" className="ops-btn ops-btn--sm" onClick={exportCsv} disabled={cdrList.length === 0}>
              <Download size={12} /> Xuất CSV
            </button>
          </div>

          <div
            ref={tableRef}
            className="rmx-table-wrap"
            style={{ flex: 1, minHeight: 180, overflow: 'auto' }}
            onScroll={isVirtualized ? handleScroll : undefined}
          >
            <table className="rmx-table rmx-grid">
              <thead>
                <tr>
                  <th>Thời điểm</th>
                  <th>Phòng</th>
                  <th>Điểm cầu</th>
                  <th>Giao thức</th>
                  <th>Thời lượng</th>
                  <th>Nguyên nhân / Mã ngắt</th>
                  <th>TX / RX Video</th>
                  <th>Mất gói</th>
                  <th style={{ textAlign: 'right' }}>SIP BYE</th>
                </tr>
              </thead>
              <tbody>
                {cdrList.length === 0 ? (
                  <tr>
                    <td colSpan={9} style={{ padding: '24px 14px', textAlign: 'center', color: 'var(--text-muted)' }}>
                      {loading ? 'Đang tải dữ liệu CDR...' : 'Không có dữ liệu CDR trong khoảng thời gian đã chọn.'}
                    </td>
                  </tr>
                ) : (
                  <>
                    {topSpacerHeight > 0 && (
                      <tr aria-hidden="true">
                        <td colSpan={9} style={{ height: topSpacerHeight, padding: 0, border: 0 }} />
                      </tr>
                    )}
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
                            <span>{r.disconnectCause || 'NORMAL_CLEARING'}</span>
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
                                title="Xem gói tin SIP BYE chẩn đoán"
                                onClick={() => void openByePacket(id)}
                              >
                                <FileText size={11} /> BYE
                              </button>
                            ) : (
                              '—'
                            )}
                          </td>
                        </tr>
                      );
                    })}
                    {bottomSpacerHeight > 0 && (
                      <tr aria-hidden="true">
                        <td colSpan={9} style={{ height: bottomSpacerHeight, padding: 0, border: 0 }} />
                      </tr>
                    )}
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
          <div className="ops-subpanel" style={{ padding: 10, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <input className="ops-input ops-input--sm" type="date" aria-label="Từ ngày báo cáo" value={from} onChange={(e) => setFrom(e.target.value)} />
            <input className="ops-input ops-input--sm" type="date" aria-label="Đến ngày báo cáo" value={to} onChange={(e) => setTo(e.target.value)} />
            <select className="ops-select ops-select--sm" value={reportFormat} onChange={(e) => setReportFormat(e.target.value)}>
              <option value="csv">CSV</option>
              <option value="xlsx">Excel (XLSX)</option>
              <option value="pdf">PDF</option>
            </select>
            <button type="button" className="ops-btn ops-btn--sm ops-btn--primary" onClick={() => void createServerReport()}>
              <Plus size={12} /> Tạo báo cáo CDR trên MCU
            </button>
            <button type="button" className="ops-btn ops-btn--sm" disabled={reportsLoading} onClick={() => void loadReports()}>
              <RefreshCw size={12} className={reportsLoading ? 'ops-spin' : ''} /> Làm mới
            </button>
          </div>

          <div className="rmx-table-wrap" style={{ flex: 1, minHeight: 180, overflow: 'auto' }}>
            <table className="rmx-table rmx-grid">
              <thead>
                <tr>
                  <th>Tên báo cáo</th>
                  <th>Định dạng</th>
                  <th>Khoảng thời gian</th>
                  <th>Trạng thái</th>
                  <th style={{ width: 120, textAlign: 'right' }}>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {reports.length === 0 ? (
                  <tr>
                    <td colSpan={5} style={{ padding: 20, textAlign: 'center', color: 'var(--text-muted)' }}>
                      {reportsLoading ? 'Đang tải...' : 'Chưa có báo cáo CDR server nào.'}
                    </td>
                  </tr>
                ) : (
                  reports.map((rep) => (
                    <tr key={rep.id}>
                      <td style={{ fontWeight: 600 }}>{rep.name || `Báo cáo #${rep.id}`}</td>
                      <td className="ops-mono">{(rep.format || 'csv').toUpperCase()}</td>
                      <td className="ops-mono" style={{ fontSize: 11 }}>
                        {rep.from || '—'} → {rep.to || '—'}
                      </td>
                      <td>
                        <span className="ops-badge ops-badge--emerald">{rep.status || 'ready'}</span>
                      </td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <div style={{ display: 'inline-flex', gap: 4 }}>
                          <a
                            className="ops-btn ops-btn--xs ops-btn--sky-soft"
                            style={{ textDecoration: 'none' }}
                            href={opsApi.cdrReportDownloadUrl(mcuId, rep.id)}
                            download
                          >
                            <Download size={11} /> Tải
                          </a>
                          <button
                            type="button"
                            className="ops-btn ops-btn--xs ops-btn--red-soft"
                            onClick={async () => {
                              try {
                                await opsApi.deleteCdrReport(mcuId, rep.id);
                                say?.(`Đã xóa báo cáo "${rep.name || rep.id}"`);
                                await loadReports();
                              } catch (err) {
                                setError(getErrorMessage(err));
                              }
                            }}
                          >
                            <Trash2 size={11} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* SIP BYE Packet Viewer Modal */}
      {byeModal && (
        <RmxModal
          title={`Chẩn đoán SIP BYE Packet · CDR #${byeModal.id}`}
          ariaLabel="SIP BYE Packet"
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
            {byeLoading ? 'Đang tải...' : byeModal.packet}
          </pre>
        </RmxModal>
      )}
    </div>
  );
};

export default CdrHistoryView;
