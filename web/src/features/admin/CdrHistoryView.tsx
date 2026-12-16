import { useCallback, useEffect, useRef, useState, type FC } from 'react';
import { Download, RefreshCw, Search } from 'lucide-react';
import { useListVirtualizer } from '@/hooks';
import { opsApi } from '@/services';
import type { CdrRecord } from '@/types/vinteo';
import { formatDateTimeVi, formatDuration, getErrorMessage } from '@/utils/formatters';

export interface CdrHistoryViewProps {
  mcuId: string;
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

export const CdrHistoryView: FC<CdrHistoryViewProps> = ({ mcuId, refreshSignal = 0 }) => {
  const [cdrList, setCdrList] = useState<CdrRecord[]>([]);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [from, setFrom] = useState(defaultFrom);
  const [to, setTo] = useState(defaultTo);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const reqSeqRef = useRef(0);

  const {
    containerRef: tableRef,
    isVirtualized,
    handleScroll,
    visibleItems,
    topSpacerHeight,
    bottomSpacerHeight,
  } = useListVirtualizer(cdrList, { rowHeight: 36, threshold: 80, resetKey: `${mcuId}:${from}:${to}:${debouncedSearch}` });

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(t);
  }, [search]);

  const load = useCallback(async (q = debouncedSearch) => {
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
  }, [mcuId, from, to, debouncedSearch]);

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) void load();
    });
    return () => {
      cancelled = true;
    };
  }, [load, refreshSignal]);

  const exportCsv = () => {
    const header = ['Thời gian', 'Hội nghị', 'Điểm cầu', 'Giao thức', 'Thời lượng (giây)'];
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
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14, flex: 1, minHeight: 0 }}>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <div className="ops-search-box" style={{ flex: 1, minWidth: 240 }}>
          <Search size={13} color="var(--text-dim)" />
          <input
            className="ops-bare-input"
            placeholder="Tìm tên phòng họp, điểm cầu trong lịch sử CDR..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void load(search);
            }}
          />
        </div>
        <input className="ops-input ops-input--sm" type="date" aria-label="Từ ngày" value={from} onChange={(e) => setFrom(e.target.value)} />
        <input className="ops-input ops-input--sm" type="date" aria-label="Đến ngày" value={to} onChange={(e) => setTo(e.target.value)} />
        <button type="button" className="ops-btn ops-btn--sm ops-btn--primary" onClick={() => void load()} disabled={loading}>
          <RefreshCw size={12} className={loading ? 'ops-spin' : ''} /> Tra cứu ({cdrList.length})
        </button>
        <button type="button" className="ops-btn ops-btn--sm" onClick={exportCsv} disabled={cdrList.length === 0}>
          <Download size={12} /> Xuất CSV
        </button>
      </div>

      {error && <div className="ops-error-box">{error}</div>}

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
              <th>Phòng họp</th>
              <th>Điểm cầu</th>
              <th>Giao thức</th>
              <th>Thời lượng</th>
            </tr>
          </thead>
          <tbody>
            {cdrList.length === 0 ? (
              <tr>
                <td colSpan={5} style={{ padding: '24px 14px', textAlign: 'center', color: 'var(--text-muted)' }}>
                  {loading ? 'Đang tải dữ liệu CDR...' : 'Không có dữ liệu CDR trong khoảng thời gian đã chọn.'}
                </td>
              </tr>
            ) : (
              <>
              {topSpacerHeight > 0 && (
                <tr aria-hidden="true">
                  <td colSpan={5} style={{ height: topSpacerHeight, padding: 0, border: 0 }} />
                </tr>
              )}
              {visibleItems.map((r, idx) => {
                const row = r as Record<string, unknown>;
                const rawTs = row.callDate ?? row.eventDate;
                const timeStr =
                  typeof rawTs === 'number'
                    ? formatDateTimeVi(rawTs < 1e12 ? rawTs * 1000 : rawTs)
                    : String(r.startTime || row.date || '—');
                return (
                  <tr key={String(r.id ?? idx)}>
                    <td className="ops-mono">{timeStr}</td>
                    <td style={{ fontWeight: 700 }}>{String(row.conferenceNumber || r.conference || '—')}</td>
                    <td>{String(row.callerName || row.callerNumber || row.participant || row.caller || r.name || '—')}</td>
                    <td className="ops-mono">{String(r.protocol || '—')}</td>
                    <td className="ops-mono ops-tabular">{r.duration != null ? formatDuration(Number(r.duration)) : '—'}</td>
                  </tr>
                );
              })}
              {bottomSpacerHeight > 0 && (
                <tr aria-hidden="true">
                  <td colSpan={5} style={{ height: bottomSpacerHeight, padding: 0, border: 0 }} />
                </tr>
              )}
              </>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default CdrHistoryView;
