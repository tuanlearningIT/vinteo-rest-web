import type { FC } from 'react';
import { Activity, Cpu, HardDrive, Network, RefreshCw, Server } from 'lucide-react';
import { useSystemStatusQuery } from '@/queries';
import { formatDuration } from '@/utils/formatters';

export const SystemStatusView: FC<{ mcuId: string }> = ({ mcuId }) => {
  const { data, isFetching, refetch } = useSystemStatusQuery(mcuId, !!mcuId);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: 13 }}>
          <Activity size={14} color="var(--text-accent)" />
          Trạng thái Hệ thống Vinteo ({mcuId || '—'})
        </span>
        <button type="button" className="ops-btn ops-btn--sm" onClick={() => void refetch()} disabled={isFetching}>
          <RefreshCw size={12} className={isFetching ? 'ops-spin' : ''} /> Làm mới
        </button>
      </div>

      {data && (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 10 }}>
            <div className="ops-subpanel" style={{ padding: 10 }}>
              <div style={{ fontSize: 11, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 5 }}>
                <Cpu size={12} /> CPU Máy chủ điều phối
              </div>
              <div className="ops-mono" style={{ fontSize: 20, fontWeight: 800, marginTop: 4 }}>{data.cpuPct}%</div>
            </div>
            <div className="ops-subpanel" style={{ padding: 10 }}>
              <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>RAM Máy chủ điều phối</div>
              <div className="ops-mono" style={{ fontSize: 20, fontWeight: 800, marginTop: 4 }}>{data.memPct}%</div>
            </div>
            <div className="ops-subpanel" style={{ padding: 10 }}>
              <div style={{ fontSize: 11, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 5 }}>
                <HardDrive size={12} /> Lưu trữ (Disk)
              </div>
              <div className="ops-mono" style={{ fontSize: 20, fontWeight: 800, marginTop: 4 }}>
                {data.diskPct != null ? `${data.diskPct}%` : '—'}
              </div>
            </div>
            <div className="ops-subpanel" style={{ padding: 10 }}>
              <div style={{ fontSize: 11, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 5 }}>
                <Network size={12} /> Gateways trực tuyến
              </div>
              <div className="ops-mono" style={{ fontSize: 20, fontWeight: 800, marginTop: 4 }}>
                {data.gatewaysOnline}/{data.gatewaysTotal}
              </div>
            </div>
          </div>

          <div className="ops-subpanel" style={{ padding: 10, fontSize: 12, display: 'flex', gap: 18, flexWrap: 'wrap' }}>
            <span>Phiên bản MCU: <b>{data.version}</b></span>
            <span>Uptime máy chủ điều phối: <b className="ops-mono">{formatDuration(data.uptimeSec)}</b></span>
          </div>

          <div className="rmx-table-wrap">
            <table className="rmx-table">
              <thead>
                <tr>
                  <th>Máy chủ MCU</th>
                  <th>Địa chỉ</th>
                  <th>Vai trò</th>
                  <th>Trạng thái</th>
                  <th>CPU Host</th>
                  <th>RAM Host</th>
                  <th>Phiên bản</th>
                </tr>
              </thead>
              <tbody>
                {(data.nodes || []).map((n) => (
                  <tr key={n.id}>
                    <td style={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
                      <Server size={12} color="var(--text-accent)" /> {n.name}
                    </td>
                    <td className="ops-mono">{n.host}</td>
                    <td><span className="ops-badge ops-badge--sky">{n.role}</span></td>
                    <td>
                      <span className={`ops-badge ${n.status === 'online' ? 'ops-badge--emerald' : 'ops-badge--red'}`}>
                        {n.status === 'online' ? 'Trực tuyến' : 'Ngoại tuyến'}
                      </span>
                    </td>
                    <td className="ops-mono">{n.cpuPct}%</td>
                    <td className="ops-mono">{n.memPct}%</td>
                    <td className="ops-mono">{n.version || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
};

export default SystemStatusView;
