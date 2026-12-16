import type { FC } from 'react';
import { Code2, RefreshCw } from 'lucide-react';
import { useDeveloperLogsQuery } from '@/queries';

export const DeveloperLogsView: FC<{ refreshSignal?: number }> = () => {
  const { data = [], isFetching, refetch } = useDeveloperLogsQuery(150);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, flex: 1, minHeight: 0 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: 13 }}>
          <Code2 size={14} color="var(--text-accent)" />
          Nhật ký Kỹ thuật & Webhook (Developer Logs)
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
              <th style={{ width: 95 }}>Nguồn</th>
              <th style={{ width: 70 }}>Method</th>
              <th style={{ width: 190 }}>Path</th>
              <th style={{ width: 70 }}>Status</th>
              <th style={{ width: 80 }}>Latency</th>
              <th>Thông điệp</th>
            </tr>
          </thead>
          <tbody>
            {data.length === 0 ? (
              <tr>
                <td colSpan={7} style={{ padding: 16, textAlign: 'center', color: 'var(--text-muted)' }}>
                  Chưa có log kỹ thuật nào.
                </td>
              </tr>
            ) : (
              data.map((row) => (
                <tr key={row.id}>
                  <td className="ops-mono" style={{ fontSize: 11 }}>{new Date(row.ts).toLocaleString('vi-VN')}</td>
                  <td><span className="ops-badge ops-badge--sky">{row.source}</span></td>
                  <td className="ops-mono" style={{ fontWeight: 700 }}>{row.method}</td>
                  <td className="ops-mono" style={{ fontSize: 11 }}>{row.path}</td>
                  <td className="ops-mono" style={{ color: row.status >= 400 ? 'var(--crit)' : 'var(--ok)', fontWeight: 700 }}>{row.status}</td>
                  <td className="ops-mono">{row.durationMs}ms</td>
                  <td style={{ color: 'var(--text-secondary)' }}>{row.message || '—'}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default DeveloperLogsView;
