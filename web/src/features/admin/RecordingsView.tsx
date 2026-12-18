import { useEffect, useMemo, useState, type FC } from 'react';
import { Download, FileText, Film, Image, Loader2, Play, Plus, Search, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { RmxModal } from '@/components/RmxModal';
import { VirtualSpacerRow } from '@/components/VirtualSpacerRow';
import { useListVirtualizer } from '@/hooks';
import {
  isRecordingConversionPending,
  useBulkDeleteRecordingsMutation,
  useCreateRecordingConversionMutation,
  useDeleteRecordingConversionMutation,
  useDeleteRecordingMutation,
  useRecordingConversionsQuery,
  useRecordingProtocolsQuery,
  useRecordingsQuery,
} from '@/queries';
import { opsApi } from '@/services';
import type { RecordingConversionItem, RecordingItem } from '@/types/vinteo';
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

function triggerBrowserDownload(url: string, filename?: string): void {
  const a = document.createElement('a');
  a.href = url;
  if (filename) a.download = filename;
  else a.setAttribute('download', '');
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

function getConversionBadge(
  c: RecordingConversionItem,
  t: (k: string) => string
): { label: string; className: string; ready: boolean; pending: boolean; pct: number } {
  const ready = Boolean(c.downloadLink && String(c.downloadLink).trim() !== '');
  const rawPct = c.conversionPercentage ?? c.progress;
  const pct = rawPct != null && Number.isFinite(Number(rawPct))
    ? Math.max(0, Math.min(100, Math.round(Number(rawPct))))
    : ready
      ? 100
      : 0;
  const rawStatus = String(c.status ?? '').toLowerCase();
  const numStatus = typeof c.status === 'number' ? c.status : Number(c.status);
  const failed = rawStatus === 'error' || rawStatus === 'failed' || (Number.isFinite(numStatus) && numStatus < 0);

  if (ready) {
    return { label: t('admin.recordings.convStatusReady'), className: 'ops-badge ops-badge--green', ready: true, pending: false, pct: 100 };
  }
  if (failed) {
    return { label: t('admin.recordings.convStatusFailed'), className: 'ops-badge ops-badge--red', ready: false, pending: false, pct };
  }
  if (pct > 0 || rawStatus === 'processing' || numStatus === 1) {
    return { label: t('admin.recordings.convStatusProcessing'), className: 'ops-badge ops-badge--sky', ready: false, pending: true, pct };
  }
  return { label: t('admin.recordings.convStatusQueued'), className: 'ops-badge ops-badge--amber', ready: false, pending: true, pct };
}

export const RecordingsView: FC<RecordingsViewProps> = ({ mcuId, canDelete, say }) => {
  const { t } = useTranslation();
  const [search, setSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);

  // Modals: playback, thumbnail, conversions, protocols
  const [playRec, setPlayRec] = useState<RecordingItem | null>(null);
  const [playError, setPlayError] = useState<string | null>(null);
  const [thumbRecId, setThumbRecId] = useState<string | null>(null);
  const [convRecId, setConvRecId] = useState<string | null>(null);
  const [convFormat, setConvFormat] = useState('');
  const [convActionError, setConvActionError] = useState<string | null>(null);
  const [protoRecId, setProtoRecId] = useState<string | null>(null);
  const [protoActionError, setProtoActionError] = useState<string | null>(null);
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);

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
  const {
    data: convPayload,
    isLoading: convLoading,
    error: convError,
  } = useRecordingConversionsQuery(mcuId, convRecId);
  const conversions = useMemo(() => convPayload?.conversions ?? [], [convPayload?.conversions]);
  const hasPendingConversions = useMemo(
    () => conversions.some(isRecordingConversionPending),
    [conversions]
  );
  const createConvMut = useCreateRecordingConversionMutation(mcuId);
  const deleteConvMut = useDeleteRecordingConversionMutation(mcuId);
  const {
    data: protocols = [],
    isLoading: protoLoading,
    error: protoError,
  } = useRecordingProtocolsQuery(mcuId, protoRecId);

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

  // Only show main table / bulk action errors in the page banner; modal errors stay inside their modals.
  const error =
    actionError ||
    (queryError ? getErrorMessage(queryError, t('admin.recordings.loadError')) : null);
  const loading = isLoading || isFetching;

  const handleSafeDownload = async (
    key: string,
    url: string,
    onError: (msg: string | null) => void
  ) => {
    if (downloadingKey) return;
    onError(null);
    setDownloadingKey(key);
    try {
      const probe = await opsApi.probeDownload(url);
      triggerBrowserDownload(url, probe?.filename);
    } catch (err) {
      onError(getErrorMessage(err, t('admin.recordings.downloadError')));
    } finally {
      setDownloadingKey(null);
    }
  };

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

  // Strictly use Vinteo MCU's returned availableFormats (never fabricate 'mp4'/'mp3' which triggers PHP 422 on Vinteo)
  const formatOptions = useMemo(() => {
    const formats = convPayload?.availableFormats ?? [];
    return formats
      .map((f) => {
        const val = String(f.format || f.id || '').trim();
        if (!val) return null;
        const baseLabel = f.description || f.name || val;
        const extSuffix = f.extension && !baseLabel.toLowerCase().includes(f.extension.toLowerCase())
          ? ` (.${f.extension})`
          : '';
        return { value: val, label: `${baseLabel}${extSuffix}` };
      })
      .filter((x): x is { value: string; label: string } => x !== null);
  }, [convPayload?.availableFormats]);

  const effectiveConvFormat = formatOptions.some((o) => o.value === convFormat)
    ? convFormat
    : (formatOptions[0]?.value ?? '');

  const startConversion = async () => {
    if (!convRecId || !effectiveConvFormat) return;
    setConvActionError(null);
    try {
      await createConvMut.mutateAsync({
        id: convRecId,
        format: effectiveConvFormat,
      });
      say?.(t('admin.recordings.conversionStarted', { format: effectiveConvFormat }));
    } catch (err) {
      setConvActionError(getErrorMessage(err));
    }
  };

  const handleDeleteConversion = async (conversionId: string) => {
    if (!convRecId) return;
    setConvActionError(null);
    try {
      await deleteConvMut.mutateAsync({ recordingId: convRecId, conversionId });
      say?.(t('admin.recordings.conversionDeleted', { id: conversionId }));
    } catch (err) {
      setConvActionError(getErrorMessage(err));
    }
  };

  const allIds = useMemo(
    () => items.map((r) => (r.id != null ? String(r.id) : '')).filter(Boolean),
    [items]
  );
  const allChecked = allIds.length > 0 && allIds.every((id) => selectedIds.has(id));

  const convModalError = convActionError || (convError ? getErrorMessage(convError) : null);
  const protoModalError = protoActionError || (protoError ? getErrorMessage(protoError) : null);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, flex: 1, minHeight: 0, overflow: 'hidden' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap', flexShrink: 0 }}>
        <div className="ops-search-box" style={{ flex: '0 1 380px' }}>
          <Search size={13} color="var(--icon-sky)" />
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
            <>
              <button
                type="button"
                className="ops-btn ops-btn--sm"
                onClick={() => setSelectedIds(new Set())}
              >
                {t('common.clearSelection')}
              </button>
              <button
                type="button"
                className="ops-btn ops-btn--sm ops-btn--danger"
                onClick={() => setConfirmBulkDelete(true)}
              >
                <Trash2 size={12} /> {t('admin.recordings.bulkDeleteBtn', { count: selectedIds.size })}
              </button>
            </>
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
                    disabled={allIds.length === 0}
                    aria-label={t('admin.recordings.selectAllAria')}
                    onChange={() =>
                      setSelectedIds((prev) => {
                        const next = new Set(prev);
                        if (allChecked) {
                          for (const id of allIds) next.delete(id);
                        } else {
                          for (const id of allIds) next.add(id);
                        }
                        return next;
                      })
                    }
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
                  const dlKey = id ? `rec:${id}` : '';
                  const isDownloading = dlKey !== '' && downloadingKey === dlKey;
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
                                className="ops-btn ops-btn--xs ops-btn--green-soft"
                                title={t('admin.recordings.playTitle')}
                                onClick={() => {
                                  setPlayError(null);
                                  setPlayRec(r);
                                }}
                              >
                                <Play size={11} /> {t('admin.recordings.playBtn')}
                              </button>
                              <button
                                type="button"
                                className="ops-btn ops-btn--xs"
                                title={t('admin.recordings.thumbTitle')}
                                onClick={() => setThumbRecId(id)}
                              >
                                <Image size={11} color="var(--icon-teal)" />
                              </button>
                              <button
                                type="button"
                                className="ops-btn ops-btn--xs"
                                title={t('admin.recordings.convertTitle')}
                                onClick={() => {
                                  setConvActionError(null);
                                  setConvFormat('');
                                  setConvRecId(id);
                                }}
                              >
                                <Film size={11} color="var(--icon-indigo)" /> {t('admin.recordings.convertBtn')}
                              </button>
                              <button
                                type="button"
                                className="ops-btn ops-btn--xs"
                                title={t('admin.recordings.protocolTitle')}
                                onClick={() => {
                                  setProtoActionError(null);
                                  setProtoRecId(id);
                                }}
                              >
                                <FileText size={11} color="var(--icon-sky)" /> {t('admin.recordings.protocolBtn')}
                              </button>
                              <button
                                type="button"
                                className="ops-btn ops-btn--xs ops-btn--sky-soft"
                                disabled={downloadingKey !== null}
                                title={t('admin.recordings.downloadTitle')}
                                onClick={() =>
                                  void handleSafeDownload(
                                    dlKey,
                                    opsApi.recordingDownloadUrl(mcuId, id),
                                    setActionError
                                  )
                                }
                              >
                                {isDownloading ? <Loader2 size={11} className="ops-spin" /> : <Download size={11} />}
                                {' '}{t('admin.recordings.downloadBtn')}
                              </button>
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

      {/* Video / Audio Playback Preview Modal */}
      {playRec && playRec.id != null && (
        <RmxModal
          title={t('admin.recordings.playModalTitle', { id: String(playRec.id) })}
          ariaLabel={t('admin.recordings.playModalAria')}
          width={760}
          onClose={() => {
            setPlayRec(null);
            setPlayError(null);
          }}
          bodyStyle={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap', fontSize: 12, color: 'var(--text-muted)' }}>
            <span>
              <strong style={{ color: 'var(--text-primary)' }}>
                {[playRec.conferenceNumber || playRec.conference, playRec.description || playRec.name].filter(Boolean).join(' · ') || `#${playRec.id}`}
              </strong>
              {playRec.date || playRec.createdAt ? ` · ${String(playRec.date || playRec.createdAt)}` : ''}
            </span>
            <span className="ops-mono">
              {playRec.duration != null ? formatDuration(Number(playRec.duration)) : '—'}
              {' · '}
              {formatBytes(playRec.fileSize ?? playRec.size)}
            </span>
          </div>

          {playRec.videoFile === false ? (
            <audio
              key={String(playRec.id)}
              controls
              autoPlay
              preload="metadata"
              src={opsApi.recordingStreamUrl(mcuId, String(playRec.id))}
              style={{ width: '100%' }}
              onError={() => setPlayError(t('admin.recordings.playCodecError'))}
            />
          ) : (
            <video
              key={String(playRec.id)}
              controls
              autoPlay
              playsInline
              preload="metadata"
              poster={opsApi.recordingThumbnailUrl(mcuId, String(playRec.id))}
              src={opsApi.recordingStreamUrl(mcuId, String(playRec.id))}
              style={{ width: '100%', maxHeight: 440, background: '#000', border: '1px solid var(--border-default)' }}
              onError={() => setPlayError(t('admin.recordings.playCodecError'))}
            />
          )}

          {playError && (
            <div className="ops-error-box" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <span>{playError}</span>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="ops-btn ops-btn--xs ops-btn--primary"
                  onClick={() => {
                    const id = String(playRec.id);
                    setPlayRec(null);
                    setPlayError(null);
                    setConvActionError(null);
                    setConvFormat('');
                    setConvRecId(id);
                  }}
                >
                  <Film size={11} /> {t('admin.recordings.convertBtn')}
                </button>
                <button
                  type="button"
                  className="ops-btn ops-btn--xs ops-btn--sky-soft"
                  disabled={downloadingKey !== null}
                  onClick={() =>
                    void handleSafeDownload(
                      `play:${String(playRec.id)}`,
                      opsApi.recordingDownloadUrl(mcuId, String(playRec.id)),
                      setPlayError
                    )
                  }
                >
                  <Download size={11} /> {t('admin.recordings.downloadBtn')}
                </button>
              </div>
            </div>
          )}
        </RmxModal>
      )}

      {/* Thumbnail Preview Modal */}
      {thumbRecId && (
        <RmxModal
          title={t('admin.recordings.thumbModalTitle', { id: thumbRecId })}
          ariaLabel={t('admin.recordings.thumbModalAria')}
          width={520}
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
          width={640}
          onClose={() => {
            setConvRecId(null);
            setConvActionError(null);
          }}
          bodyStyle={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}
        >
          {convModalError && <div className="ops-error-box">{convModalError}</div>}

          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <select
              className="ops-select ops-select--sm"
              style={{ flex: '1 1 260px' }}
              disabled={convLoading || formatOptions.length === 0}
              value={effectiveConvFormat}
              onChange={(e) => setConvFormat(e.target.value)}
            >
              {convLoading ? (
                <option value="">{t('admin.recordings.loadingFormats')}</option>
              ) : formatOptions.length === 0 ? (
                <option value="">{t('admin.recordings.noAvailableFormats')}</option>
              ) : (
                formatOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))
              )}
            </select>
            <button
              type="button"
              className="ops-btn ops-btn--sm ops-btn--primary"
              disabled={convLoading || !effectiveConvFormat || createConvMut.isPending}
              onClick={() => void startConversion()}
            >
              {createConvMut.isPending ? <Loader2 size={12} className="ops-spin" /> : <Plus size={12} />}
              {' '}{t('admin.recordings.startConvBtn')}
            </button>
          </div>

          {hasPendingConversions && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '6px 10px',
                fontSize: 12,
                background: 'var(--sky-soft, #e0f2fe)',
                color: 'var(--sky-text, #0369a1)',
                border: '1px solid var(--sky-border, #bae6fd)',
              }}
            >
              <Loader2 size={13} className="ops-spin" color="var(--icon-sky)" style={{ flexShrink: 0 }} />
              <span>{t('admin.recordings.convPollingHint')}</span>
            </div>
          )}

          <div className="rmx-table-wrap">
            <table className="rmx-table rmx-grid">
              <thead>
                <tr>
                  <th>{t('admin.recordings.colId')}</th>
                  <th>{t('admin.recordings.colFormat')}</th>
                  <th>{t('admin.recordings.colFileSize')}</th>
                  <th>{t('admin.recordings.colStatus')}</th>
                  <th>{t('admin.recordings.colProgress')}</th>
                  <th style={{ textAlign: 'right' }}>{t('admin.recordings.colActions')}</th>
                </tr>
              </thead>
              <tbody>
                {convLoading && conversions.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ padding: 14, textAlign: 'center', color: 'var(--text-muted)' }}>
                      {t('common.loading')}
                    </td>
                  </tr>
                ) : conversions.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ padding: 14, textAlign: 'center', color: 'var(--text-muted)' }}>
                      {t('admin.recordings.emptyConv')}
                    </td>
                  </tr>
                ) : (
                  conversions.map((c) => {
                    const badge = getConversionBadge(c, t);
                    const convDlKey = `conv:${c.id}`;
                    const isDl = downloadingKey === convDlKey;
                    return (
                      <tr key={c.id}>
                        <td className="ops-mono">{c.id}</td>
                        <td className="ops-mono">{(c.extension || c.format || '—').toUpperCase()}</td>
                        <td className="ops-mono">{formatBytes(c.fileSize)}</td>
                        <td>
                          <span className={badge.className} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                            {badge.pending && <Loader2 size={10} className="ops-spin" />}
                            {badge.label}
                          </span>
                        </td>
                        <td className="ops-mono ops-tabular">{badge.pct}%</td>
                        <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                          <div style={{ display: 'inline-flex', gap: 4 }}>
                            <button
                              type="button"
                              className="ops-btn ops-btn--xs ops-btn--sky-soft"
                              disabled={!badge.ready || downloadingKey !== null}
                              title={badge.ready ? t('admin.recordings.downloadBtn') : t('admin.recordings.convWaitToDownload')}
                              onClick={() =>
                                void handleSafeDownload(
                                  convDlKey,
                                  opsApi.recordingConversionDownloadUrl(mcuId, c.id),
                                  setConvActionError
                                )
                              }
                            >
                              {isDl ? <Loader2 size={11} className="ops-spin" /> : <Download size={11} />}
                            </button>
                            {canDelete && (
                              <button
                                type="button"
                                className="ops-btn ops-btn--xs ops-btn--red-soft"
                                disabled={deleteConvMut.isPending}
                                title={t('common.delete')}
                                onClick={() => void handleDeleteConversion(c.id)}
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
        </RmxModal>
      )}

      {/* Protocols Modal */}
      {protoRecId && (
        <RmxModal
          title={t('admin.recordings.protoModalTitle', { id: protoRecId })}
          ariaLabel={t('admin.recordings.protoModalAria')}
          width={560}
          onClose={() => {
            setProtoRecId(null);
            setProtoActionError(null);
          }}
          bodyStyle={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}
        >
          {protoModalError ? (
            <div className="ops-error-box">{protoModalError}</div>
          ) : (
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
                  {protoLoading ? (
                    <tr>
                      <td colSpan={4} style={{ padding: 14, textAlign: 'center', color: 'var(--text-muted)' }}>
                        {t('common.loading')}
                      </td>
                    </tr>
                  ) : protocols.length === 0 ? (
                    <tr>
                      <td colSpan={4} style={{ padding: 14, textAlign: 'center', color: 'var(--text-muted)' }}>
                        {t('admin.recordings.emptyProto')}
                      </td>
                    </tr>
                  ) : (
                    protocols.map((p) => {
                      const pKey = `proto:${protoRecId}:${p.id}`;
                      const isDl = downloadingKey === pKey;
                      return (
                        <tr key={p.id}>
                          <td style={{ fontWeight: 600 }}>{p.description || p.name || p.channel || p.id}</td>
                          <td className="ops-mono">{p.channel || p.type || 'protocol'}</td>
                          <td className="ops-mono">{formatBytes(p.fileSize ?? p.size)}</td>
                          <td style={{ textAlign: 'right' }}>
                            <button
                              type="button"
                              className="ops-btn ops-btn--xs ops-btn--sky-soft"
                              disabled={downloadingKey !== null}
                              onClick={() =>
                                void handleSafeDownload(
                                  pKey,
                                  opsApi.recordingProtocolDownloadUrl(mcuId, protoRecId, p.id),
                                  setProtoActionError
                                )
                              }
                            >
                              {isDl ? <Loader2 size={11} className="ops-spin" /> : <Download size={11} />}
                              {' '}{t('admin.recordings.downloadBtn')}
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          )}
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
