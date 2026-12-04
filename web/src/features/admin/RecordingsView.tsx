import { useCallback, useEffect, useRef, useState, type FC } from 'react';
import { Download, RefreshCw, Search, Trash2 } from 'lucide-react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { opsApi } from '@/services';
import type { RecordingItem } from '@/types/vinteo';
import { formatDuration, getErrorMessage } from '@/utils/formatters';

export interface RecordingsViewProps {
  mcuId: string;
  canDelete: boolean;
  refreshSignal?: number;
}

function extractList(res: unknown): RecordingItem[] {
  if (Array.isArray(res)) return res as RecordingItem[];
  if (res && typeof res === 'object') {
    const o = res as Record<string, unknown>;
    if (Array.isArray(o.records)) return o.records as RecordingItem[];
    if (Array.isArray(o.items)) return o.items as RecordingItem[];
    if (Array.isArray(o.data)) return o.data as RecordingItem[];
    if (o.data && typeof o.data === 'object' && Array.isArray((o.data as Record<string, unknown>).records)) {
      return (o.data as Record<string, unknown>).records as RecordingItem[];
    }
  }
  return [];
}

function formatBytes(val: unknown): string {
  const n = Number(val);
  if (!Number.isFinite(n) || n <= 0) return '—';
  if (n >= 1024 * 1024 * 1024) return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  if (n >= 1024) return `${Math.round(n / 1024)} KB`;
  return `${n} B`;
}

export const RecordingsView: FC<RecordingsViewProps> = ({ mcuId, canDelete, refreshSignal = 0 }) => {
  const [items, setItems] = useState<RecordingItem[]>([]);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const reqSeqRef = useRef(0);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(t);
  }, [search]);

  const load = useCallback(async (q = debouncedSearch) => {
    if (!mcuId) return;
    const seq = ++reqSeqRef.current;
    setLoading(true);
    setError(null);
    try {
      const res = await opsApi.recordings(mcuId, q.trim() ? { search: q.trim() } : {});
      if (seq !== reqSeqRef.current) return;
      setItems(extractList(res));
    } catch (err) {
      if (seq !== reqSeqRef.current) return;
      setError(getErrorMessage(err, 'Không tải được danh sách bản ghi'));
    } finally {
      if (seq === reqSeqRef.current) setLoading(false);
    }
  }, [mcuId, debouncedSearch]);

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) void load();
    });
    return () => {
      cancelled = true;
    };
  }, [load, refreshSignal]);

  const handleDelete = async (id: string) => {
    setDeleteTarget(null);
    setError(null);
    try {
      await opsApi.deleteRecording(mcuId, id);
      await load();
    } catch (err) {
      setError(getErrorMessage(err, 'Không xóa được bản ghi'));
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
        <div className="ops-search-box" style={{ flex: '0 1 380px' }}>
          <Search size={13} color="var(--text-dim)" />
          <input
            className="ops-bare-input"
            placeholder="Tìm theo tiêu đề, số phòng họp..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void load(search);
            }}
          />
        </div>
        <button type="button" className="ops-btn ops-btn--sm" onClick={() => void load()} disabled={loading}>
          <RefreshCw size={12} className={loading ? 'ops-spin' : ''} /> Làm mới
        </button>
      </div>
      {error && <div className="ops-error-box">{error}</div>}
      <div className="rmx-table-wrap">
        <table className="rmx-table">
          <thead>
            <tr>
              <th>ID</th>
              <th>Hội nghị</th>
              <th>Thời gian</th>
              <th>Thời lượng</th>
              <th>Kích thước</th>
              <th style={{ textAlign: 'right' }}>Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {items.length === 0 ? (
              <tr>
                <td colSpan={6} style={{ padding: '20px 12px', textAlign: 'center', color: 'var(--text-muted)' }}>
                  {loading ? 'Đang tải...' : 'Chưa có bản ghi nào trên MCU Vinteo.'}
                </td>
              </tr>
            ) : (
              items.map((r, idx) => {
                const rec = r as Record<string, unknown>;
                const id = r.id != null ? String(r.id) : null;
                const confLabel = [rec.conferenceNumber || r.conference, rec.description || r.name].filter(Boolean).join(' · ') || '—';
                const sizeVal = rec.fileSize ?? r.size;
                return (
                  <tr key={id ?? idx}>
                    <td className="ops-mono">{id ?? '—'}</td>
                    <td style={{ fontWeight: 600 }}>{confLabel}</td>
                    <td className="ops-mono">{String(r.date || r.createdAt || '—')}</td>
                    <td className="ops-mono ops-tabular">{r.duration != null ? formatDuration(Number(r.duration)) : '—'}</td>
                    <td className="ops-mono ops-tabular">{formatBytes(sizeVal)}</td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <div style={{ display: 'inline-flex', gap: 4 }}>
                        {id ? (
                          <a
                            className="ops-btn ops-btn--xs ops-btn--sky-soft"
                            style={{ textDecoration: 'none' }}
                            href={`/api/mcus/${encodeURIComponent(mcuId)}/recordings/${encodeURIComponent(id)}/download`}
                            download
                            title="Tải tệp ghi hình về máy"
                          >
                            <Download size={11} /> Tải về
                          </a>
                        ) : null}
                        {canDelete && id && (
                          <button
                            type="button"
                            className="ops-btn ops-btn--xs ops-btn--red-soft"
                            onClick={() => setDeleteTarget(id)}
                          >
                            <Trash2 size={11} /> Xóa
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {deleteTarget && (
        <ConfirmDialog
          title="Xóa bản ghi hội nghị"
          message={`Xóa bản ghi #${deleteTarget} khỏi máy chủ MCU Vinteo?`}
          confirmLabel="Xóa bản ghi"
          danger
          onCancel={() => setDeleteTarget(null)}
          onConfirm={() => void handleDelete(deleteTarget)}
        />
      )}
    </div>
  );
};

export default RecordingsView;
