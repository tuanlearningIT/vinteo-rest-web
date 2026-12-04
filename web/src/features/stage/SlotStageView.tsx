import { memo, useEffect, useMemo, useRef, useState, type CSSProperties, type DragEvent, type FC } from 'react';
import { ArrowLeftRight, GripVertical, Hand, MicOff, Star, Trash2, UserPlus, X } from 'lucide-react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { SmartLayoutPicker } from '@/components/SmartLayoutPicker';
import { Z_INDEX } from '@/styles/zIndex';
import { MOSAICS, type ConferenceDetail, type ConferenceSummary, type DragPayload, type ParticipantInfo } from '@/types/vinteo';
import { allowDrop, getDrag, setDrag } from '@/utils/dnd';

export interface SlotStageViewProps {
  conf: ConferenceSummary | null;
  detail: ConferenceDetail | null;
  parts: ParticipantInfo[];
  touchMode?: boolean;
  touchPick?: DragPayload | null;
  onTouchPick?: (payload: DragPayload | null) => void;
  onPlace?: (idx: number, source: Record<string, unknown>, label?: string) => void;
  onClear?: (idx: number) => void;
  onSwap?: (a: number, b: number) => void;
  onClearAll?: () => void;
  onMosaic?: (code: string) => void;
  say?: (msg: string, level?: 'info' | 'warn' | 'error') => void;
}

const SlotStageViewComponent: FC<SlotStageViewProps> = ({
  conf,
  detail,
  parts,
  touchMode = false,
  touchPick = null,
  onTouchPick,
  onPlace,
  onClear,
  onSwap,
  onClearAll,
  onMosaic,
  say,
}) => {
  const [overIdx, setOverIdx] = useState<number | null>(null);
  const [pickerCellIdx, setPickerCellIdx] = useState<number | null>(null);
  const [cellMenuIdx, setCellMenuIdx] = useState<number | null>(null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const holdFiredRef = useRef(false);

  const code = detail?.layout?.mosaic ?? null;
  const mosaic = code ? MOSAICS[code] ?? null : null;
  const cells = detail?.layout?.cells || [];
  const byId = useMemo(() => Object.fromEntries(parts.map((p) => [p.id, p])), [parts]);
  const totalSlots = mosaic?.cells?.length || 0;
  const assignedCount = cells.filter(Boolean).length;

  const placePayload = (idx: number, d: DragPayload) => {
    if (d.kind === 'cell') {
      if (d.index !== idx) onSwap?.(d.index, idx);
      return;
    }
    if (!conf?.active) {
      say?.('Hội nghị chưa bật. Bật phòng trước khi ghim điểm cầu.', 'error');
      return;
    }
    if (d.kind === 'participant') onPlace?.(idx, { kind: 'participant', id: d.id }, d.label);
    else if (d.kind === 'account') onPlace?.(idx, { kind: 'account', number: d.number }, d.label);
    else if (d.kind === 'address') onPlace?.(idx, { kind: 'address', address: d.address, protocol: d.protocol }, d.label);
  };

  const handleDrop = (e: DragEvent, idx: number) => {
    e.preventDefault();
    setOverIdx(null);
    const d = getDrag(e);
    if (!d) return;
    placePayload(idx, d);
  };

  const cancelHold = () => {
    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  };

  useEffect(() => () => cancelHold(), []);

  const handleCellPointerDown = (idx: number, pid: string | null) => {
    if (!touchMode || !pid) return;
    holdFiredRef.current = false;
    cancelHold();
    holdTimerRef.current = setTimeout(() => {
      holdFiredRef.current = true;
      setCellMenuIdx(idx);
    }, 450);
  };

  const handleCellClick = (idx: number, pid: string | null, label?: string) => {
    if (!touchMode) return;
    if (holdFiredRef.current) {
      holdFiredRef.current = false;
      return;
    }
    if (touchPick) {
      placePayload(idx, touchPick);
      onTouchPick?.(null);
      return;
    }
    if (pid) {
      onTouchPick?.({ kind: 'cell', index: idx, label: label || pid });
      return;
    }
    if (!conf?.active) {
      say?.('Hội nghị chưa bật. Bật phòng trước khi đặt điểm cầu vào ô.', 'error');
      return;
    }
    setPickerCellIdx(idx);
  };

  return (
    <section className="ops-panel" style={styles.panel}>
      <div style={styles.kpiBar}>
        <div style={styles.kpiLeft}>
          <SmartLayoutPicker currentCode={code} disabled={!conf} onSelect={onMosaic} />
          <span className="ops-tabular" style={styles.kpiMeta}>
            <b>{assignedCount}</b>/{totalSlots || 'Auto'} ô
          </span>
          <span style={styles.kpiHint}>
            {touchMode ? (
              <>
                <Hand size={11} color="var(--status-warning-end)" /> Chạm điểm cầu để chọn · Chạm ô để đặt / hoán đổi · Giữ tay trên ô để mở thao tác
              </>
            ) : (
              <>
                <GripVertical size={11} /> Kéo thả điểm cầu vào ô để ghim · Kéo ô ↔ ô để hoán đổi
              </>
            )}
          </span>
        </div>

        <div style={styles.kpiRight}>
          {assignedCount > 0 && (
            <button
              type="button"
              className="ops-btn ops-btn--xs ops-btn--red-soft"
              onClick={() => setConfirmClearAll(true)}
              title="Bỏ ghim toàn bộ ô để MCU tự động sắp xếp"
            >
              <Trash2 size={11} /> Bỏ ghim ({assignedCount})
            </button>
          )}
        </div>
      </div>

      <div style={styles.stageWrap}>
        {!mosaic || mosaic.auto ? (
          <div style={styles.autoBox}>
            <div style={{ fontWeight: 700, fontSize: 13, color: 'var(--text-primary)' }}>
              Bố cục Tự động (Auto Mosaic)
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 4 }}>
              MCU Vinteo tự động chia ô theo số lượng điểm cầu đang bật camera ({parts.filter((p) => p.online).length} trực tuyến).
              Chọn một bố cục cố định ở thanh trên để ghim từng vị trí.
            </div>
          </div>
        ) : (
          <div style={styles.canvas}>
            {mosaic.cells.map((rect, idx) => {
              const pid = cells[idx] || null;
              const p = pid ? byId[pid] : null;
              const isHover = overIdx === idx;
              const isPickedCell = touchPick?.kind === 'cell' && touchPick.index === idx;
              const isTouchTarget = touchMode && !!touchPick && !isPickedCell;
              const isMain = idx === 0 && mosaic.cells.length > 1 && rect.w * rect.h > mosaic.cells[1].w * mosaic.cells[1].h * 1.4;
              const isCompact = rect.h < 0.24 || rect.w < 0.22;
              const isSpeaking = !!p?.speaking;
              const isMuted = p && p.online && !p.media?.mic;
              const isLecturer = !!p?.isLecturer;

              return (
                <div
                  key={idx}
                  draggable={!touchMode && !!pid}
                  onDragStart={(e) => !touchMode && pid && setDrag(e, { kind: 'cell', index: idx, label: p?.name || pid })}
                  onDragOver={(e) => {
                    allowDrop(e);
                    if (overIdx !== idx) setOverIdx(idx);
                  }}
                  onDragLeave={() => setOverIdx((v) => (v === idx ? null : v))}
                  onDrop={(e) => handleDrop(e, idx)}
                  onPointerDown={() => handleCellPointerDown(idx, pid)}
                  onPointerUp={cancelHold}
                  onPointerLeave={cancelHold}
                  onPointerCancel={cancelHold}
                  onClick={() => handleCellClick(idx, pid, p?.name || undefined)}
                  className={isSpeaking ? 'slot-speaking' : ''}
                  style={{
                    ...styles.slot,
                    left: `${rect.x * 100}%`,
                    top: `${rect.y * 100}%`,
                    width: `${rect.w * 100}%`,
                    height: `${rect.h * 100}%`,
                    background:
                      isHover || isTouchTarget
                        ? 'var(--surface-hover-drop)'
                        : pid
                          ? 'var(--surface-stage-tile)'
                          : 'var(--surface-stage-tile-empty)',
                    borderColor: isPickedCell
                      ? 'var(--status-warning)'
                      : isHover || isTouchTarget
                        ? 'var(--accent-primary)'
                        : isSpeaking
                          ? 'var(--status-success)'
                          : isLecturer
                            ? 'var(--status-warning)'
                            : pid
                              ? 'var(--accent-primary)'
                              : 'var(--border-default)',
                    borderStyle: isHover || isTouchTarget || isPickedCell ? 'dashed' : 'solid',
                    cursor: touchMode ? 'pointer' : pid ? 'grab' : 'default',
                  }}
                >
                  <div style={styles.slotTop}>
                    <span
                      className="ops-mono"
                      style={{
                        ...styles.slotTag,
                        backgroundColor: isMain ? 'var(--badge-sky-bg)' : 'var(--surface-sub)',
                        color: isMain ? 'var(--badge-sky-text)' : 'var(--text-muted)',
                        borderColor: isMain ? 'var(--badge-sky-border)' : 'var(--border-subtle)',
                      }}
                    >
                      {isMain ? `MAIN #${idx + 1}` : `#${idx + 1}`}
                    </span>

                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                      {isLecturer && <Star size={11} color="var(--status-warning)" />}
                      {isMuted && <MicOff size={11} color="var(--status-danger)" />}
                      {pid && (
                        <button
                          type="button"
                          style={touchMode ? { ...styles.unpinBtn, width: 24, height: 24 } : styles.unpinBtn}
                          title={`Bỏ ghim ô #${idx + 1}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            onClear?.(idx);
                          }}
                        >
                          <X size={touchMode ? 12 : 10} />
                        </button>
                      )}
                    </div>
                  </div>

                  <div style={styles.slotBottom}>
                    {pid ? (
                      <>
                        <div
                          style={{
                            fontSize: isCompact ? 10.5 : 12,
                            fontWeight: 700,
                            color: 'var(--text-primary)',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                          title={p ? `${p.name} (${p.id})` : pid}
                        >
                          {p?.name || pid}
                        </div>
                        {!isCompact && (
                          <div style={{ fontSize: 10, color: p?.online ? 'var(--text-success)' : 'var(--text-dim)' }}>
                            {isPickedCell
                              ? 'Chạm ô khác để hoán đổi'
                              : p?.online
                                ? p.protocol || 'Đã kết nối'
                                : 'Chưa kết nối trong phòng'}
                          </div>
                        )}
                      </>
                    ) : (
                      <div style={{ fontSize: isCompact ? 10 : 11.5, color: isTouchTarget ? 'var(--text-accent)' : 'var(--text-dim)', fontWeight: isTouchTarget ? 700 : 500 }}>
                        {isTouchTarget
                          ? `Chạm để đặt vào #${idx + 1}`
                          : isHover
                            ? `Thả để đặt vào #${idx + 1}`
                            : isCompact
                              ? 'Trống'
                              : touchMode
                                ? 'Chạm để đặt người'
                                : 'Ô trống'}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Touch Picker Modal: chọn điểm cầu để đặt vào ô trống #N */}
      {pickerCellIdx !== null && (
        <div
          className="ops-modal-overlay"
          style={{ zIndex: Z_INDEX.dialog }}
          role="dialog"
          aria-modal="true"
          aria-label={`Đặt điểm cầu vào ô #${pickerCellIdx + 1}`}
          onClick={() => setPickerCellIdx(null)}
        >
          <div className="ops-panel" style={{ width: 420, maxWidth: '94vw', overflow: 'hidden' }} onClick={(e) => e.stopPropagation()}>
            <div className="rmx-pane-header" style={{ height: 38, padding: '0 12px' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <UserPlus size={14} color="var(--text-accent)" />
                Đặt điểm cầu vào ô #{pickerCellIdx + 1}
              </span>
              <button type="button" className="ops-btn ops-btn--xs ops-btn--ghost" onClick={() => setPickerCellIdx(null)}>
                <X size={14} />
              </button>
            </div>
            <div style={{ maxHeight: 340, overflowY: 'auto', padding: 8, display: 'flex', flexDirection: 'column', gap: 6 }}>
              {parts.length === 0 ? (
                <div style={{ padding: 20, textAlign: 'center', fontSize: 12.5, color: 'var(--text-muted)' }}>
                  Chưa có điểm cầu nào trong phòng họp.
                </div>
              ) : (
                parts.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className="ops-btn"
                    style={{ justifyContent: 'space-between', minHeight: 42, padding: '6px 12px', width: '100%' }}
                    onClick={() => {
                      onPlace?.(pickerCellIdx, { kind: 'participant', id: p.id }, p.name || p.id);
                      setPickerCellIdx(null);
                    }}
                  >
                    <span style={{ fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {p.name || p.id}
                    </span>
                    <span className={`ops-badge ${p.online ? 'ops-badge--emerald' : ''}`}>
                      {p.online ? 'Đang kết nối' : 'Chưa kết nối'}
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Touch Cell Action Sheet (khi giữ tay vào ô đã có người) */}
      {cellMenuIdx !== null && (
        <div
          className="ops-modal-overlay"
          style={{ zIndex: Z_INDEX.dialog }}
          role="dialog"
          aria-modal="true"
          aria-label={`Thao tác ô #${cellMenuIdx + 1}`}
          onClick={() => setCellMenuIdx(null)}
        >
          <div className="ops-panel" style={{ width: 340, maxWidth: '92vw', overflow: 'hidden' }} onClick={(e) => e.stopPropagation()}>
            <div className="rmx-pane-header" style={{ height: 38, padding: '0 12px' }}>
              <span>Thao tác ô #{cellMenuIdx + 1}</span>
              <button type="button" className="ops-btn ops-btn--xs ops-btn--ghost" onClick={() => setCellMenuIdx(null)}>
                <X size={14} />
              </button>
            </div>
            <div style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <button
                type="button"
                className="ops-btn ops-btn--primary"
                style={{ minHeight: 42, justifyContent: 'center' }}
                onClick={() => {
                  const pid = cells[cellMenuIdx];
                  if (pid) onTouchPick?.({ kind: 'cell', index: cellMenuIdx, label: byId[pid]?.name || pid });
                  setCellMenuIdx(null);
                }}
              >
                <ArrowLeftRight size={14} /> Chọn để hoán đổi với ô khác
              </button>
              <button
                type="button"
                className="ops-btn ops-btn--danger"
                style={{ minHeight: 42, justifyContent: 'center' }}
                onClick={() => {
                  onClear?.(cellMenuIdx);
                  setCellMenuIdx(null);
                }}
              >
                <Trash2 size={14} /> Bỏ ghim ô #{cellMenuIdx + 1}
              </button>
            </div>
          </div>
        </div>
      )}

      {confirmClearAll && (
        <ConfirmDialog
          title="Bỏ ghim toàn bộ bố cục"
          message={`Bỏ ghim tất cả ${assignedCount} ô đang cố định để MCU tự động sắp xếp lại bố cục?`}
          confirmLabel="Bỏ ghim tất cả"
          danger
          onCancel={() => setConfirmClearAll(false)}
          onConfirm={() => {
            setConfirmClearAll(false);
            onClearAll?.();
          }}
        />
      )}
    </section>
  );
};

export const SlotStageView = memo(SlotStageViewComponent);

const styles: Record<string, CSSProperties> = {
  panel: { padding: '6px 8px 8px', display: 'flex', flexDirection: 'column', gap: 6, flexShrink: 0 },
  kpiBar: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' },
  kpiLeft: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  kpiRight: { display: 'flex', alignItems: 'center', gap: 6 },
  kpiMeta: { fontSize: 11.5, color: 'var(--text-secondary)' },
  kpiHint: { display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11, color: 'var(--text-muted)' },
  stageWrap: {
    backgroundColor: 'var(--surface-stage-wrap)',
    border: '1px solid var(--border-subtle)',
    padding: '10px 12px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  },
  canvas: {
    position: 'relative',
    width: '100%',
    maxWidth: 560,
    aspectRatio: '16 / 9',
    backgroundColor: 'var(--surface-stage)',
    border: '1px solid var(--border-default)',
  },
  slot: {
    position: 'absolute',
    borderWidth: 1,
    padding: '4px 6px',
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'space-between',
    overflow: 'hidden',
    userSelect: 'none',
    transition: 'border-color 0.12s ease, background-color 0.12s ease',
  },
  slotTop: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 4 },
  slotTag: { fontSize: 9.5, fontWeight: 700, padding: '0 4px', border: '1px solid var(--border-subtle)', lineHeight: '15px' },
  slotBottom: { minWidth: 0, display: 'flex', flexDirection: 'column', gap: 1 },
  unpinBtn: {
    width: 16,
    height: 16,
    padding: 0,
    border: '1px solid var(--border-default)',
    backgroundColor: 'var(--surface-panel)',
    color: 'var(--text-muted)',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    cursor: 'pointer',
  },
  autoBox: { padding: '28px 16px', textAlign: 'center', maxWidth: 460 },
};
