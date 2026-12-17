import { useCallback, useEffect, useRef, useState, type FC } from 'react';
import { Download, FileText, Film, Image, Plus, RefreshCw, Search, Trash2 } from 'lucide-react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { RmxModal } from '@/components/RmxModal';
import { opsApi } from '@/services';
import type { RecordingConversionItem, RecordingItem, RecordingProtocolItem } from '@/types/vinteo';
import { formatDuration, getErrorMessage } from '@/utils/formatters';

export interface RecordingsViewProps {
  mcuId: string;
  canDelete: boolean;
  say?: (msg: string, level?: 'info' | 'warn' | 'error') => void;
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

export const RecordingsView: FC<RecordingsViewProps> = ({ mcuId, canDelete, say, refreshSignal = 0 }) => {
  const [items, setItems] = useState<RecordingItem[]>([]);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);

  // Modals: thumbnail, conversions, protocols
  const [thumbRecId, setThumbRecId] = useState<string | null>(null);
  const [convRecId, setConvRecId] = useState<string | null>(null);
  const [conversions, setConversions] = useState<RecordingConversionItem[]>([]);
  const [convFormat, setConvFormat] = useState('mp4');
  const [convRes, setConvRes] = useState('1280x720');
  const [protoRecId, setProtoRecId] = useState<string | null>(null);
  const [protocols, setProtocols] = useState<RecordingProtocolItem[]>([]);
  const reqSeqRef = useRef(0);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(t);
  }, [search]);

  const load = useCallback(
    async (q = debouncedSearch) => {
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
    },
    [mcuId, debouncedSearch]
  );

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
      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
      say?.(`Đã xóa bản ghi #${id}`);
      await load();
    } catch (err) {
      setError(getErrorMessage(err, 'Không xóa được bản ghi'));
    }
  };

  const handleBulkDelete = async () => {
    const ids = Array.from(selectedIds);
    setConfirmBulkDelete(false);
    if (!ids.length) return;
    setError(null);
    try {
      await opsApi.bulkDeleteRecordings(mcuId, ids);
      setSelectedIds(new Set());
      say?.(`Đã xóa hàng loạt ${ids.length} bản ghi`);
      await load();
    } catch (err) {
      setError(getErrorMessage(err, 'Không xóa hàng loạt được'));
    }
  };

  const openConversions = async (id: string) => {
    setConvRecId(id);
    setConversions([]);
    try {
      const list = await opsApi.listRecordingConversions(mcuId, id);
      setConversions(Array.isArray(list) ? list : []);
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  const startConversion = async () => {
    if (!convRecId) return;
    try {
      await opsApi.createRecordingConversion(mcuId, convRecId, { format: convFormat, resolution: convRes });
      say?.(`Đã tạo tác vụ chuyển đổi ${convFormat.toUpperCase()} (${convRes})`);
      const list = await opsApi.listRecordingConversions(mcuId, convRecId);
      setConversions(Array.isArray(list) ? list : []);
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  const openProtocols = async (id: string) => {
    setProtoRecId(id);
    setProtocols([]);
    try {
      const list = await opsApi.listRecordingProtocols(mcuId, id);
      setProtocols(Array.isArray(list) ? list : []);
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  const allIds = items.map((r) => (r.id != null ? String(r.id) : '')).filter(Boolean);
  const allChecked = allIds.length > 0 && allIds.every((id) => selectedIds.has(id));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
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
        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          {canDelete && selectedIds.size > 0 && (
            <button
              type="button"
              className="ops-btn ops-btn--sm ops-btn--danger"
              onClick={() => setConfirmBulkDelete(true)}
            >
              <Trash2 size={12} /> Xóa hàng loạt ({selectedIds.size})
            </button>
          )}
          <button type="button" className="ops-btn ops-btn--sm" onClick={() => void load()} disabled={loading}>
            <RefreshCw size={12} className={loading ? 'ops-spin' : ''} /> Làm mới
          </button>
        </div>
      </div>

      {error && <div className="ops-error-box">{error}</div>}

      <div className="rmx-table-wrap">
        <table className="rmx-table">
          <thead>
            <tr>
              {canDelete && (
                <th style={{ width: 28 }}>
                  <input
                    type="checkbox"
                    checked={allChecked}
                    aria-label="Chọn tất cả bản ghi"
                    onChange={() => setSelectedIds(allChecked ? new Set() : new Set(allIds))}
                  />
                </th>
              )}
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
                <td colSpan={canDelete ? 7 : 6} style={{ padding: '20px 12px', textAlign: 'center', color: 'var(--text-muted)' }}>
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
                    {canDelete && (
                      <td>
                        {id && (
                          <input
                            type="checkbox"
                            checked={selectedIds.has(id)}
                            onChange={() =>
                              setSelectedIds((prev) => {
                                const next = new Set(prev);
                                if (next.has(id)) next.delete(id);
                                else next.add(id);
                                return next;
                              })
                            }
                          />
                        )}
                      </td>
                    )}
                    <td className="ops-mono">{id ?? '—'}</td>
                    <td style={{ fontWeight: 600 }}>{confLabel}</td>
                    <td className="ops-mono">{String(r.date || r.createdAt || '—')}</td>
                    <td className="ops-mono ops-tabular">{r.duration != null ? formatDuration(Number(r.duration)) : '—'}</td>
                    <td className="ops-mono ops-tabular">{formatBytes(sizeVal)}</td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <div style={{ display: 'inline-flex', gap: 4 }}>
                        {id && (
                          <>
                            <button
                              type="button"
                              className="ops-btn ops-btn--xs"
                              title="Xem ảnh thu nhỏ (Thumbnail)"
                              onClick={() => setThumbRecId(id)}
                            >
                              <Image size={11} />
                            </button>
                            <button
                              type="button"
                              className="ops-btn ops-btn--xs"
                              title="Chuyển đổi định dạng (Conversions)"
                              onClick={() => void openConversions(id)}
                            >
                              <Film size={11} /> Convert
                            </button>
                            <button
                              type="button"
                              className="ops-btn ops-btn--xs"
                              title="Biên bản / Giao thức cuộc họp (Protocols)"
                              onClick={() => void openProtocols(id)}
                            >
                              <FileText size={11} /> Protocol
                            </button>
                            <a
                              className="ops-btn ops-btn--xs ops-btn--sky-soft"
                              style={{ textDecoration: 'none' }}
                              href={`/api/mcus/${encodeURIComponent(mcuId)}/recordings/${encodeURIComponent(id)}/download`}
                              download
                              title="Tải tệp ghi hình về máy"
                            >
                              <Download size={11} /> Tải
                            </a>
                          </>
                        )}
                        {canDelete && id && (
                          <button
                            type="button"
                            className="ops-btn ops-btn--xs ops-btn--red-soft"
                            onClick={() => setDeleteTarget(id)}
                          >
                            <Trash2 size={11} />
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

      {/* Thumbnail Preview Modal */}
      {thumbRecId && (
        <RmxModal
          title={`Ảnh thu nhỏ bản ghi #${thumbRecId}`}
          ariaLabel="Ảnh thu nhỏ bản ghi"
          width={520}
          closeOnBackdrop
          onClose={() => setThumbRecId(null)}
          bodyStyle={{ padding: 12, textAlign: 'center' }}
        >
          <img
            src={opsApi.recordingThumbnailUrl(mcuId, thumbRecId)}
            alt={`Thumbnail ${thumbRecId}`}
            style={{ maxWidth: '100%', maxHeight: 320, border: '1px solid var(--border-default)' }}
          />
        </RmxModal>
      )}

      {/* Conversions Modal */}
      {convRecId && (
        <RmxModal
          title={`Chuyển đổi định dạng (Conversions) · #${convRecId}`}
          ariaLabel="Chuyển đổi bản ghi"
          width={560}
          closeOnBackdrop
          onClose={() => setConvRecId(null)}
          bodyStyle={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}
        >
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <select className="ops-select ops-select--sm" value={convFormat} onChange={(e) => setConvFormat(e.target.value)}>
              <option value="mp4">MP4 (H.264)</option>
              <option value="webm">WebM</option>
              <option value="mp3">MP3 (Chỉ âm thanh)</option>
            </select>
            <select className="ops-select ops-select--sm" value={convRes} onChange={(e) => setConvRes(e.target.value)}>
              <option value="1920x1080">1080p</option>
              <option value="1280x720">720p</option>
              <option value="854x480">480p</option>
            </select>
            <button type="button" className="ops-btn ops-btn--sm ops-btn--primary" onClick={() => void startConversion()}>
              <Plus size={12} /> Tạo tác vụ chuyển đổi
            </button>
          </div>
          <div className="rmx-table-wrap">
            <table className="rmx-table rmx-grid">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Định dạng</th>
                  <th>Độ phân giải</th>
                  <th>Trạng thái</th>
                  <th>Tiến độ</th>
                </tr>
              </thead>
              <tbody>
                {conversions.length === 0 ? (
                  <tr>
                    <td colSpan={5} style={{ padding: 14, textAlign: 'center', color: 'var(--text-muted)' }}>
                      Chưa có tác vụ chuyển đổi nào.
                    </td>
                  </tr>
                ) : (
                  conversions.map((c) => (
                    <tr key={c.id}>
                      <td className="ops-mono">{c.id}</td>
                      <td className="ops-mono">{(c.format || 'mp4').toUpperCase()}</td>
                      <td className="ops-mono">{c.resolution || '—'}</td>
                      <td><span className="ops-badge ops-badge--sky">{c.status || 'done'}</span></td>
                      <td className="ops-mono">{c.progress != null ? `${c.progress}%` : '100%'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </RmxModal>
      )}

      {/* Protocols Modal */}
      {protoRecId && (
        <RmxModal
          title={`Biên bản & Giao thức (Protocols) · #${protoRecId}`}
          ariaLabel="Giao thức bản ghi"
          width={540}
          closeOnBackdrop
          onClose={() => setProtoRecId(null)}
          bodyStyle={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}
        >
          <div className="rmx-table-wrap">
            <table className="rmx-table rmx-grid">
              <thead>
                <tr>
                  <th>Tên tệp</th>
                  <th>Loại</th>
                  <th>Kích thước</th>
                  <th style={{ textAlign: 'right' }}>Tải về</th>
                </tr>
              </thead>
              <tbody>
                {protocols.length === 0 ? (
                  <tr>
                    <td colSpan={4} style={{ padding: 14, textAlign: 'center', color: 'var(--text-muted)' }}>
                      Không có tệp giao thức / biên bản nào.
                    </td>
                  </tr>
                ) : (
                  protocols.map((p) => (
                    <tr key={p.id}>
                      <td style={{ fontWeight: 600 }}>{p.name || p.id}</td>
                      <td className="ops-mono">{p.type || 'txt'}</td>
                      <td className="ops-mono">{formatBytes(p.size)}</td>
                      <td style={{ textAlign: 'right' }}>
                        <a
                          className="ops-btn ops-btn--xs ops-btn--sky-soft"
                          style={{ textDecoration: 'none' }}
                          href={opsApi.recordingProtocolDownloadUrl(mcuId, protoRecId, p.id)}
                          download
                        >
                          <Download size={11} /> Tải
                        </a>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </RmxModal>
      )}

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

      {confirmBulkDelete && (
        <ConfirmDialog
          title="Xóa hàng loạt bản ghi"
          message={`Xóa vĩnh viễn ${selectedIds.size} bản ghi đã chọn trên MCU Vinteo?`}
          confirmLabel={`Xóa ${selectedIds.size} bản ghi`}
          danger
          onCancel={() => setConfirmBulkDelete(false)}
          onConfirm={() => void handleBulkDelete()}
        />
      )}
    </div>
  );
};

export default RecordingsView;
