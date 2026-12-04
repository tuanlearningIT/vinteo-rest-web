import { useCallback, useEffect, useRef, useState, type FC } from 'react';
import { RefreshCw } from 'lucide-react';
import { opsApi } from '@/services';
import type { AuditEntry } from '@/types/vinteo';
import { formatDateTimeVi, getErrorMessage } from '@/utils/formatters';

export interface AuditViewProps {
  refreshSignal?: number;
}

export const AuditView: FC<AuditViewProps> = ({ refreshSignal = 0 }) => {
  const [auditList, setAuditList] = useState<AuditEntry[]>([]);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const reqSeqRef = useRef(0);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(t);
  }, [search]);

  const load = useCallback(async (q = debouncedSearch) => {
    const seq = ++reqSeqRef.current;
    setLoading(true);
    setError(null);
    try {
      const data = await opsApi.audit(200, q);
      if (seq !== reqSeqRef.current) return;
      setAuditList(data);
    } catch (err) {
      if (seq !== reqSeqRef.current) return;
      setError(getErrorMessage(err, 'Không tải được nhật ký kiểm toán'));
    } finally {
      if (seq === reqSeqRef.current) setLoading(false);
    }
  }, [debouncedSearch]);

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) void load();
    });
    return () => {
      cancelled = true;
    };
  }, [load, refreshSignal]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {error && <div className="ops-error-box">{error}</div>}
      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <input
          className="ops-input ops-input--sm"
          style={{ width: 280 }}
          placeholder="Lọc theo người dùng, hành động..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void load(search);
          }}
        />
        <button type="button" className="ops-btn ops-btn--sm" onClick={() => void load()} disabled={loading}>
          <RefreshCw size={11} className={loading ? 'ops-spin' : ''} /> Tìm kiếm
        </button>
      </div>

      <div className="rmx-table-wrap">
        <table className="rmx-table">
          <thead>
            <tr>
              <th>Thời gian</th>
              <th>Người dùng</th>
              <th>Hành động</th>
              <th>MCU / Phòng</th>
              <th>Chi tiết</th>
            </tr>
          </thead>
          <tbody>
            {auditList.length === 0 ? (
              <tr>
                <td colSpan={5} style={{ padding: '20px 12px', textAlign: 'center', color: 'var(--text-muted)' }}>
                  {loading ? 'Đang tải...' : 'Chưa có nhật ký kiểm toán.'}
                </td>
              </tr>
            ) : (
              auditList.map((a, idx) => (
                <tr key={`${a.ts}_${idx}`}>
                  <td className="ops-mono" style={{ whiteSpace: 'nowrap' }}>{formatDateTimeVi(a.ts)}</td>
                  <td style={{ fontWeight: 600 }}>{a.user || 'system'}</td>
                  <td className="ops-mono">{a.action}</td>
                  <td className="ops-mono" style={{ fontSize: 10.5, color: 'var(--text-secondary)' }}>
                    {a.mcu ? `${a.mcu}${a.conf ? ` / ${a.conf}` : ''}` : '—'}
                  </td>
                  <td className="ops-mono" style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
                    {a.detail ? JSON.stringify(a.detail) : '—'}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default AuditView;
