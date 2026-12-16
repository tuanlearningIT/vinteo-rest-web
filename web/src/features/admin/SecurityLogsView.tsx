import type { FC } from 'react';
import { RefreshCw, ShieldAlert } from 'lucide-react';
import { useSecurityLogsQuery } from '@/queries';

export const SecurityLogsView: FC<{ refreshSignal?: number }> = () => {
  const { data = [], isFetching, refetch } = useSecurityLogsQuery(150);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, flex: 1, minHeight: 0 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: 13 }}>
          <ShieldAlert size={14} color="var(--status-warning-end)" />
          Nhật ký Bảo mật (Security Logs)
        </span>
        <button type="button" className="ops-btn ops-btn--sm" onClick={() => void refetch()} disabled={isFetching}>
          <RefreshCw size={12} className={isFetching ? 'ops-spin' : ''} /> Làm mới
        </button>
      </div>
      <div className="rmx-table-wrap" style={{ flex: 1, minHeight: 180, overflow: 'auto' }}>
        <table className="rmx-table rmx-grid">
          <thead>
            <tr>
              <th style={{ width: 145 }}>Thời gian</th>
              <th style={{ width: 90 }}>Mức độ</th>
              <th style={{ width: 120 }}>Tác nhân</th>
              <th style={{ width: 115 }}>IP</th>
              <th style={{ width: 150 }}>Sự kiện</th>
              <th>Chi tiết</th>
            </tr>
          </thead>
          <tbody>
            {data.length === 0 ? (
              <tr>
                <td colSpan={6} style={{ padding: 16, textAlign: 'center', color: 'var(--text-muted)' }}>
                  Chưa có sự kiện bảo mật nào được ghi nhận.
                </td>
              </tr>
            ) : (
              data.map((row) => (
                <tr key={row.id}>
                  <td className="ops-mono" style={{ fontSize: 11 }}>{new Date(row.ts).toLocaleString('vi-VN')}</td>
                  <td>
                    <span className={`ops-badge ${row.severity === 'critical' ? 'ops-badge--red' : row.severity === 'warn' ? 'ops-badge--amber' : 'ops-badge--sky'}`}>
                      {row.severity}
                    </span>
                  </td>
                  <td style={{ fontWeight: 600 }}>{row.actor}</td>
                  <td className="ops-mono" style={{ fontSize: 11 }}>{row.ip}</td>
                  <td className="ops-mono" style={{ fontSize: 11 }}>{row.event}</td>
                  <td style={{ color: 'var(--text-secondary)' }}>{row.detail || '—'}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default SecurityLogsView;
