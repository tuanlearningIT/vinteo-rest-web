import { useEffect, useMemo, useState, type FC } from 'react';
import { Download, FileText, Film, Image, Plus, Search, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { RmxModal } from '@/components/RmxModal';
import { VirtualSpacerRow } from '@/components/VirtualSpacerRow';
import { useListVirtualizer } from '@/hooks';
import {
  useBulkDeleteRecordingsMutation,
  useCreateRecordingConversionMutation,
  useDeleteRecordingMutation,
  useRecordingConversionsQuery,
  useRecordingProtocolsQuery,
  useRecordingsQuery,
} from '@/queries';
import { opsApi } from '@/services';
import { formatDuration, getErrorMessage } from '@/utils/formatters';

export interface RecordingsViewProps {
  mcuId: string;
  canDelete: boolean;
  say?: (msg: string, level?: 'info' | 'warn' | 'error') => void;
}

function formatBytes(val: unknown): string {
  const n = Number(val);
  if (!Number.isFinite(n) || n <= 0) return '—';
  if (n >= 1024 * 1024 * 1024) return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  if (n >= 1024) return `${Math.round(n / 1024)} KB`;
  return `${n} B`;
}

export const RecordingsView: FC<RecordingsViewProps> = ({ mcuId, canDelete, say }) => {
  const { t } = useTranslation();
  const [search, setSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);

  // Modals: thumbnail, conversions, protocols
  const [thumbRecId, setThumbRecId] = useState<string | null>(null);
  const [convRecId, setConvRecId] = useState<string | null>(null);
  const [convFormat, setConvFormat] = useState('mp4');
  const [convRes, setConvRes] = useState('1280x720');
  const [protoRecId, setProtoRecId] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => setAppliedSearch(search.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  const queryParams = useMemo<Record<string, string>>(() => {
    const params: Record<string, string> = {};
    if (appliedSearch) params.search = appliedSearch;
    return params;
  }, [appliedSearch]);

  const {
    data: items = [],
    isLoading,
    isFetching,
    error: queryError,
    refetch,
  } = useRecordingsQuery(mcuId, queryParams, !!mcuId);

  const deleteMut = useDeleteRecordingMutation(mcuId);
  const bulkDeleteMut = useBulkDeleteRecordingsMutation(mcuId);
  const { data: conversions = [], error: convError } = useRecordingConversionsQuery(mcuId, convRecId);
  const createConvMut = useCreateRecordingConversionMutation(mcuId);
  const { data: protocols = [], error: protoError } = useRecordingProtocolsQuery(mcuId, protoRecId);

  const {
    containerRef: tableRef,
    isVirtualized,
    handleScroll,
    visibleItems,
    topSpacerHeight,
    bottomSpacerHeight,
    rowHeight,
  } = useListVirtualizer(items, {
    rowHeight: 44,
    threshold: 30,
    resetKey: `${mcuId}:${appliedSearch}`,
  });

  const error =
    actionError ||
    (queryError ? getErrorMessage(queryError, t('admin.recordings.loadError')) : null) ||
    (convError ? getErrorMessage(convError) : null) ||
    (protoError ? getErrorMessage(protoError) : null);
  const loading = isLoading || isFetching;

  const handleDelete = async (id: string) => {
    setDeleteTarget(null);
    setActionError(null);
    try {
      await deleteMut.mutateAsync(id);
      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
      say?.(t('admin.recordings.deletedOne', { id }));
    } catch (err) {
      setActionError(getErrorMessage(err, t('admin.recordings.deleteError')));
    }
  };

  const handleBulkDelete = async () => {
    const ids = Array.from(selectedIds);
    setConfirmBulkDelete(false);
    if (!ids.length) return;
    setActionError(null);
    try {
      await bulkDeleteMut.mutateAsync(ids);
      setSelectedIds(new Set());
      say?.(t('admin.recordings.deletedBulk', { count: ids.length }));
    } catch (err) {
      setActionError(getErrorMessage(err, t('admin.recordings.bulkDeleteError')));
    }
  };

  const startConversion = async () => {
    if (!convRecId) return;
    setActionError(null);
    try {
      await createConvMut.mutateAsync({
        id: convRecId,
        body: { format: convFormat, resolution: convRes },
      });
      say?.(t('admin.recordings.conversionStarted', { format: convFormat.toUpperCase(), res: convRes }));
    } catch (err) {
      setActionError(getErrorMessage(err));
    }
  };

  const allIds = useMemo(
    () => items.map((r) => (r.id != null ? String(r.id) : '')).filter(Boolean),
    [items]
  );
  const allChecked = allIds.length > 0 && allIds.every((id) => selectedIds.has(id));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, flex: 1, minHeight: 0, overflow: 'hidden' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap', flexShrink: 0 }}>
        <div className="ops-search-box" style={{ flex: '0 1 380px' }}>
          <Search size={13} color="var(--text-dim)" />
          <input
            className="ops-bare-input"
            placeholder={t('admin.recordings.searchPlaceholder')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                const trimmed = search.trim();
                if (trimmed !== appliedSearch) setAppliedSearch(trimmed);
                else void refetch();
              }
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
              <Trash2 size={12} /> {t('admin.recordings.bulkDeleteBtn', { count: selectedIds.size })}
            </button>
          )}
        </div>
      </div>

      {error && <div className="ops-error-box" style={{ flexShrink: 0 }}>{error}</div>}

      <div
        ref={tableRef}
        className="rmx-table-wrap"
        style={{ flex: 1, minHeight: 180, overflow: 'auto' }}
        onScroll={isVirtualized ? handleScroll : undefined}
      >
        <table className="rmx-table rmx-grid rmx-table--vrow-44">
          <thead>
            <tr>
              {canDelete && (
                <th style={{ width: 28 }}>
                  <input
                    type="checkbox"
                    checked={allChecked}
                    aria-label={t('admin.recordings.selectAllAria')}
                    onChange={() => setSelectedIds(allChecked ? new Set() : new Set(allIds))}
                  />
                </th>
              )}
              <th>{t('admin.recordings.colId')}</th>
              <th>{t('admin.recordings.colConference')}</th>
              <th>{t('admin.recordings.colDate')}</th>
              <th>{t('admin.recordings.colDuration')}</th>
              <th>{t('admin.recordings.colSize')}</th>
              <th style={{ textAlign: 'right' }}>{t('admin.recordings.colActions')}</th>
            </tr>
          </thead>
          <tbody>
            {items.length === 0 ? (
              <tr>
                <td colSpan={canDelete ? 7 : 6} style={{ padding: '20px 12px', textAlign: 'center', color: 'var(--text-muted)' }}>
                  {loading ? t('common.loading') : t('admin.recordings.empty')}
                </td>
              </tr>
            ) : (
              <>
                <VirtualSpacerRow height={topSpacerHeight} colSpan={canDelete ? 7 : 6} rowHeight={rowHeight} />
                {visibleItems.map((r, idx) => {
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
                                title={t('admin.recordings.thumbTitle')}
                                onClick={() => setThumbRecId(id)}
                              >
                                <Image size={11} />
                              </button>
                              <button
                                type="button"
                                className="ops-btn ops-btn--xs"
                                title={t('admin.recordings.convertTitle')}
                                onClick={() => setConvRecId(id)}
                              >
                                <Film size={11} /> {t('admin.recordings.convertBtn')}
                              </button>
                              <button
                                type="button"
                                className="ops-btn ops-btn--xs"
                                title={t('admin.recordings.protocolTitle')}
                                onClick={() => setProtoRecId(id)}
                              >
                                <FileText size={11} /> {t('admin.recordings.protocolBtn')}
                              </button>
                              <a
                                className="ops-btn ops-btn--xs ops-btn--sky-soft"
                                style={{ textDecoration: 'none' }}
                                href={`/api/mcus/${encodeURIComponent(mcuId)}/recordings/${encodeURIComponent(id)}/download`}
                                download
                                title={t('admin.recordings.downloadTitle')}
                              >
                                <Download size={11} /> {t('admin.recordings.downloadBtn')}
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
                })}
                <VirtualSpacerRow height={bottomSpacerHeight} colSpan={canDelete ? 7 : 6} rowHeight={rowHeight} />
              </>
            )}
          </tbody>
        </table>
      </div>

      {/* Thumbnail Preview Modal */}
      {thumbRecId && (
        <RmxModal
          title={t('admin.recordings.thumbModalTitle', { id: thumbRecId })}
          ariaLabel={t('admin.recordings.thumbModalAria')}
          width={520}
          closeOnBackdrop
          onClose={() => setThumbRecId(null)}
          bodyStyle={{ padding: 12, textAlign: 'center' }}
        >
          <img
            src={opsApi.recordingThumbnailUrl(mcuId, thumbRecId)}
            alt={t('admin.recordings.thumbAlt', { id: thumbRecId })}
            style={{ maxWidth: '100%', maxHeight: 320, border: '1px solid var(--border-default)' }}
          />
        </RmxModal>
      )}

      {/* Conversions Modal */}
      {convRecId && (
        <RmxModal
          title={t('admin.recordings.convModalTitle', { id: convRecId })}
          ariaLabel={t('admin.recordings.convModalAria')}
          width={560}
          closeOnBackdrop
          onClose={() => setConvRecId(null)}
          bodyStyle={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}
        >
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <select className="ops-select ops-select--sm" value={convFormat} onChange={(e) => setConvFormat(e.target.value)}>
              <option value="mp4">{t('admin.recordings.mp4Option')}</option>
              <option value="webm">{t('admin.recordings.webmOption')}</option>
              <option value="mp3">{t('admin.recordings.audioOnlyMp3')}</option>
            </select>
            <select className="ops-select ops-select--sm" value={convRes} onChange={(e) => setConvRes(e.target.value)}>
              <option value="1920x1080">1080p</option>
              <option value="1280x720">720p</option>
              <option value="854x480">480p</option>
            </select>
            <button
              type="button"
              className="ops-btn ops-btn--sm ops-btn--primary"
              disabled={createConvMut.isPending}
              onClick={() => void startConversion()}
            >
              <Plus size={12} /> {t('admin.recordings.startConvBtn')}
            </button>
          </div>
          <div className="rmx-table-wrap">
            <table className="rmx-table rmx-grid">
              <thead>
                <tr>
                  <th>{t('admin.recordings.colId')}</th>
                  <th>{t('admin.recordings.colFormat')}</th>
                  <th>{t('admin.recordings.colResolution')}</th>
                  <th>{t('admin.recordings.colStatus')}</th>
                  <th>{t('admin.recordings.colProgress')}</th>
                </tr>
              </thead>
              <tbody>
                {conversions.length === 0 ? (
                  <tr>
                    <td colSpan={5} style={{ padding: 14, textAlign: 'center', color: 'var(--text-muted)' }}>
                      {t('admin.recordings.emptyConv')}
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
          title={t('admin.recordings.protoModalTitle', { id: protoRecId })}
          ariaLabel={t('admin.recordings.protoModalAria')}
          width={540}
          closeOnBackdrop
          onClose={() => setProtoRecId(null)}
          bodyStyle={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}
        >
          <div className="rmx-table-wrap">
            <table className="rmx-table rmx-grid">
              <thead>
                <tr>
                  <th>{t('admin.recordings.colFileName')}</th>
                  <th>{t('admin.recordings.colFileType')}</th>
                  <th>{t('admin.recordings.colFileSize')}</th>
                  <th style={{ textAlign: 'right' }}>{t('admin.recordings.colDownload')}</th>
                </tr>
              </thead>
              <tbody>
                {protocols.length === 0 ? (
                  <tr>
                    <td colSpan={4} style={{ padding: 14, textAlign: 'center', color: 'var(--text-muted)' }}>
                      {t('admin.recordings.emptyProto')}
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
                          <Download size={11} /> {t('admin.recordings.downloadBtn')}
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
          title={t('admin.recordings.deleteTitle')}
          message={t('admin.recordings.deleteMsg', { id: deleteTarget })}
          confirmLabel={t('admin.recordings.deleteConfirmBtn')}
          danger
          onCancel={() => setDeleteTarget(null)}
          onConfirm={() => void handleDelete(deleteTarget)}
        />
      )}

      {confirmBulkDelete && (
        <ConfirmDialog
          title={t('admin.recordings.bulkDeleteTitle')}
          message={t('admin.recordings.bulkDeleteMsg', { count: selectedIds.size })}
          confirmLabel={t('admin.recordings.bulkDeleteConfirmBtn', { count: selectedIds.size })}
          danger
          onCancel={() => setConfirmBulkDelete(false)}
          onConfirm={() => void handleBulkDelete()}
        />
      )}
    </div>
  );
};

export default RecordingsView;
