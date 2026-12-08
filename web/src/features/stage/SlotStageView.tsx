import { memo, useEffect, useMemo, useRef, useState, type CSSProperties, type DragEvent, type FC } from 'react';
import { ArrowLeftRight, AudioLines, GripVertical, Hand, MicOff, Pin, Star, Trash2, UserPlus, X } from 'lucide-react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { SmartLayoutPicker } from '@/components/SmartLayoutPicker';
import { Z_INDEX } from '@/styles/zIndex';
import { MOSAICS, type ConferenceDetail, type ConferenceSummary, type DragPayload, type ParticipantInfo } from '@/types/vinteo';
import { allowDrop, clearDrag, getDrag, hasDragPayload, hasGroupDragPayload, setDrag } from '@/utils/dnd';

const EMPTY_SLOTS: Array<string | null> = [];

export interface SlotStageViewProps {
  conf: ConferenceSummary | null;
  detail: ConferenceDetail | null;
  parts: ParticipantInfo[];
  compact?: boolean;
  expanded?: boolean;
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
  compact = false,
  expanded = false,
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
  const cells = detail?.layout?.cells ?? EMPTY_SLOTS;
  const onScreen = detail?.layout?.onScreen ?? EMPTY_SLOTS;
  const byId = useMemo(() => Object.fromEntries(parts.map((p) => [p.id, p])), [parts]);
  const totalSlots = mosaic?.cells?.length || 0;
  const pinnedCount = cells.filter(Boolean).length;

  const { resolvedSlots, overflowParts } = useMemo(() => {
    if (!totalSlots) {
      return {
        resolvedSlots: [] as Array<{ pid: string | null; pinned: boolean; source: 'pinned' | 'mcu' | 'auto' | 'empty' }>,
        overflowParts: [] as ParticipantInfo[],
      };
    }
    const used = new Set<string>();
    const result: Array<{ pid: string | null; pinned: boolean; source: 'pinned' | 'mcu' | 'auto' | 'empty' }> = Array.from(
      { length: totalSlots },
      () => ({ pid: null, pinned: false, source: 'empty' as const })
    );

    // 1. Pinned cells take top priority
    for (let i = 0; i < totalSlots; i++) {
      const pid = cells[i] || null;
      if (pid) {
        result[i] = { pid, pinned: true, source: 'pinned' };
        used.add(pid);
      }
    }

    // 2. Actual MCU nowOnScreen positions for unpinned cells
    for (let i = 0; i < totalSlots; i++) {
      if (result[i].pid) continue;
      const pid = onScreen[i] || null;
      if (pid && !used.has(pid) && (!byId[pid] || byId[pid].online)) {
        result[i] = { pid, pinned: false, source: 'mcu' };
        used.add(pid);
      }
    }

    // 3. Fallback: auto-fill remaining online participants (lecturer -> speaking -> online order)
    const remaining = parts
      .filter((p) => p.online && !used.has(p.id))
      .sort((a, b) => Number(!!b.isLecturer) - Number(!!a.isLecturer) || Number(!!b.speaking) - Number(!!a.speaking));
    let nextIdx = 0;
    for (let i = 0; i < totalSlots && nextIdx < remaining.length; i++) {
      if (result[i].pid) continue;
      const p = remaining[nextIdx++];
      result[i] = { pid: p.id, pinned: false, source: 'auto' };
      used.add(p.id);
    }

    return { resolvedSlots: result, overflowParts: remaining.slice(nextIdx) };
  }, [totalSlots, cells, onScreen, parts, byId]);

  const occupiedCount = resolvedSlots.filter((s) => !!s.pid).length;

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
    setOverIdx(null);
    const d = getDrag(e);
    if (!d || d.kind === 'group' || d.kind === 'folder') return;
    e.preventDefault();
    e.stopPropagation();
    clearDrag();
    placePayload(idx, d);
  };

  const cancelHold = () => {
    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  };

  useEffect(() => {
    const clearHover = () => setOverIdx(null);
    window.addEventListener('dragend', clearHover);
    return () => {
      cancelHold();
      window.removeEventListener('dragend', clearHover);
    };
  }, []);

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
    <section
      className="ops-panel"
      style={expanded ? { ...styles.panel, flex: '1 1 0', flexShrink: undefined, minHeight: 0 } : styles.panel}
    >
      <div style={styles.kpiBar}>
        <div style={{ ...styles.kpiLeft, overflow: 'hidden', flex: 1 }}>
          <SmartLayoutPicker currentCode={code} disabled={!conf} onSelect={onMosaic} />
          <span className="ops-tabular" style={styles.kpiMeta}>
            <b>{occupiedCount}</b>/{totalSlots || 'Auto'} ô
          </span>
          {compact ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 4, overflowX: 'auto', minWidth: 0, flex: 1, paddingBottom: 1 }}>
              {mosaic && !mosaic.auto ? (
                resolvedSlots.map((slot, idx) => {
                  const p = slot.pid ? byId[slot.pid] : null;
                  const isHover = overIdx === idx;
                  const isSpeaking = !!p?.speaking;
                  return (
                    <div
                      key={idx}
                      onDragEnter={(e) => {
                        if (!hasDragPayload(e) || hasGroupDragPayload(e)) return;
                        allowDrop(e);
                        e.stopPropagation();
                        if (overIdx !== idx) setOverIdx(idx);
                      }}
                      onDragOver={(e) => {
                        if (!hasDragPayload(e) || hasGroupDragPayload(e)) return;
                        allowDrop(e);
                        e.stopPropagation();
                        if (overIdx !== idx) setOverIdx(idx);
                      }}
                      onDragLeave={(e) => {
                        if (e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget)) {
                          return;
                        }
                        setOverIdx((v) => (v === idx ? null : v));
                      }}
                      onDrop={(e) => handleDrop(e, idx)}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                        padding: '2px 6px',
                        borderRadius: 'var(--radius-sm)',
                        border: `1px solid ${
                          isHover
                            ? 'var(--accent-primary)'
                            : isSpeaking
                              ? 'var(--status-success)'
                              : slot.pinned
                                ? 'var(--accent-primary)'
                                : 'var(--border-default)'
                        }`,
                        backgroundColor: isHover
                          ? 'var(--surface-hover-drop)'
                          : isSpeaking
                            ? 'color-mix(in srgb, var(--status-success) 12%, var(--surface-panel))'
                            : slot.pid
                              ? 'var(--surface-panel)'
                              : 'var(--surface-sub)',
                        fontSize: 10.5,
                        whiteSpace: 'nowrap',
                        flexShrink: 0,
                      }}
                      title={p ? `#${idx + 1}: ${p.name || p.id}` : `Ô #${idx + 1} trống — thả điểm cầu vào để ghim`}
                    >
                      <span className="ops-mono" style={{ fontSize: 9.5, fontWeight: 700, color: idx === 0 ? 'var(--badge-sky-text)' : 'var(--text-muted)' }}>
                        #{idx + 1}
                      </span>
                      {isSpeaking && <AudioLines size={10} color="var(--badge-emerald-text)" />}
                      {slot.pinned && <Pin size={9} color="var(--accent-primary)" />}
                      <span style={{ fontWeight: slot.pid ? 700 : 400, color: slot.pid ? 'var(--text-primary)' : 'var(--text-dim)', maxWidth: 110, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {slot.pid ? p?.name || slot.pid : 'Trống'}
                      </span>
                      {slot.pinned && (
                        <button
                          type="button"
                          style={{ border: 'none', background: 'transparent', color: 'var(--text-muted)', cursor: 'pointer', padding: 0, display: 'inline-flex' }}
                          title={`Bỏ ghim ô #${idx + 1}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            onClear?.(idx);
                          }}
                        >
                          <X size={10} />
                        </button>
                      )}
                    </div>
                  );
                })
              ) : (
                <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                  Bố cục tự động ({parts.filter((p) => p.online).length} trực tuyến)
                </span>
              )}
            </div>
          ) : (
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
          )}
        </div>

        <div style={styles.kpiRight}>
          {pinnedCount > 0 && (
            <button
              type="button"
              className="ops-btn ops-btn--xs ops-btn--red-soft"
              onClick={() => setConfirmClearAll(true)}
              title="Bỏ ghim toàn bộ ô để MCU tự động sắp xếp"
            >
              <Trash2 size={11} /> Bỏ ghim ({pinnedCount})
            </button>
          )}
        </div>
      </div>

      {!compact && (
      <div
        style={
          expanded
            ? { ...styles.stageWrap, flex: 1, minHeight: 0, overflow: 'hidden', alignItems: 'stretch' }
            : styles.stageWrap
        }
      >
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
          <div
            className={expanded ? 'ops-stage-canvas--expanded' : undefined}
            style={{
              ...styles.canvas,
              height: expanded
                ? '100%'
                : Math.min(320, Math.max(205, Math.round(28 / Math.max(0.05, Math.min(...mosaic.cells.map((c) => c.h)))))),
            }}
          >
            {mosaic.cells.map((rect, idx) => {
              const slot = resolvedSlots[idx] || { pid: null, pinned: false, source: 'empty' as const };
              const pid = slot.pid;
              const isPinned = slot.pinned;
              const p = pid ? byId[pid] : null;
              const isHover = overIdx === idx;
              const isPickedCell = touchPick?.kind === 'cell' && touchPick.index === idx;
              const isTouchTarget = touchMode && !!touchPick && !isPickedCell;
              const area = rect.w * rect.h;
              const isMain = idx === 0 && mosaic.cells.length > 1 && area > mosaic.cells[1].w * mosaic.cells[1].h * 1.4;
              const isMicro = rect.h < 0.21 || rect.w < 0.14;
              const isCompact = !isMicro && (rect.h < 0.28 || rect.w < 0.22);
              const isSpeaking = !!p?.speaking;
              const isMuted = p && p.online && !p.media?.mic;
              const isLecturer = !!p?.isLecturer;
              const slotZ = Math.max(1, 20 - Math.round(area * 20));

              return (
                <div
                  key={idx}
                  draggable={!touchMode && !!pid}
                  onDragStart={(e) => {
                    if (touchMode || !pid) return;
                    if (isPinned) {
                      setDrag(e, { kind: 'cell', index: idx, label: p?.name || pid });
                    } else {
                      setDrag(e, { kind: 'participant', id: pid, conf: String(conf?.id || ''), label: p?.name || pid });
                    }
                  }}
                  onDragEnter={(e) => {
                    if (!hasDragPayload(e) || hasGroupDragPayload(e)) return;
                    allowDrop(e);
                    e.stopPropagation();
                    if (overIdx !== idx) setOverIdx(idx);
                  }}
                  onDragOver={(e) => {
                    if (!hasDragPayload(e) || hasGroupDragPayload(e)) return;
                    allowDrop(e);
                    e.stopPropagation();
                    if (overIdx !== idx) setOverIdx(idx);
                  }}
                  onDragLeave={(e) => {
                    if (e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget)) {
                      return;
                    }
                    setOverIdx((v) => (v === idx ? null : v));
                  }}
                  onDrop={(e) => handleDrop(e, idx)}
                  onPointerDown={() => handleCellPointerDown(idx, isPinned ? pid : null)}
                  onPointerUp={cancelHold}
                  onPointerLeave={cancelHold}
                  onPointerCancel={cancelHold}
                  onClick={() => handleCellClick(idx, isPinned ? pid : null, p?.name || undefined)}
                  className={isSpeaking ? 'slot-speaking' : ''}
                  style={{
                    ...styles.slot,
                    boxSizing: 'border-box',
                    zIndex: slotZ,
                    padding: isMicro ? '2px 5px' : isCompact ? '2px 5px' : '4px 6px',
                    flexDirection: isMicro ? 'row' : 'column',
                    alignItems: isMicro ? 'center' : undefined,
                    gap: isMicro ? 4 : isCompact ? 1 : undefined,
                    left: `${rect.x * 100}%`,
                    top: `${rect.y * 100}%`,
                    width: `${rect.w * 100}%`,
                    height: `${rect.h * 100}%`,
                    background:
                      isHover || isTouchTarget
                        ? 'var(--surface-hover-drop)'
                        : isSpeaking
                          ? 'color-mix(in srgb, var(--status-success) 10%, var(--surface-stage-tile))'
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
                            : isPinned
                              ? 'var(--accent-primary)'
                              : pid
                                ? 'var(--border-strong, var(--border-default))'
                                : 'var(--border-default)',
                    borderStyle: isHover || isTouchTarget || isPickedCell ? 'dashed' : 'solid',
                    cursor: touchMode ? 'pointer' : pid ? 'grab' : 'default',
                  }}
                >
                  {isMicro ? (
                    <>
                      <span
                        className="ops-mono"
                        style={{
                          ...styles.slotTag,
                          fontSize: 9,
                          lineHeight: '14px',
                          backgroundColor: isMain ? 'var(--badge-sky-bg)' : 'var(--surface-sub)',
                          color: isMain ? 'var(--badge-sky-text)' : pid ? 'var(--text-secondary)' : 'var(--text-dim)',
                          borderColor: isMain ? 'var(--badge-sky-border)' : 'var(--border-subtle)',
                          flexShrink: 0,
                        }}
                      >
                        #{idx + 1}
                      </span>
                      {pid ? (
                        <span
                          style={{
                            fontSize: 10.5,
                            fontWeight: 700,
                            color: 'var(--text-primary)',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                            lineHeight: 1.2,
                            flex: 1,
                            minWidth: 0,
                          }}
                          title={p ? `${p.name} (${p.id})` : pid}
                        >
                          {p?.name || pid}
                        </span>
                      ) : rect.w >= 0.14 ? (
                        <span
                          style={{
                            fontSize: 10,
                            color: 'var(--text-dim)',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                            lineHeight: 1.2,
                            flex: 1,
                            minWidth: 0,
                          }}
                        >
                          Trống
                        </span>
                      ) : null}
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 2, flexShrink: 0 }}>
                        {isSpeaking && <AudioLines size={9} color="var(--badge-emerald-text)" />}
                        {isMuted && <MicOff size={9} color="var(--status-danger)" />}
                        {isPinned && (
                          <button
                            type="button"
                            style={{ ...styles.unpinBtn, width: 13, height: 13 }}
                            title={`Bỏ ghim ô #${idx + 1}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              onClear?.(idx);
                            }}
                          >
                            <X size={8} />
                          </button>
                        )}
                      </div>
                    </>
                  ) : (
                    <>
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
                      {isSpeaking && (
                        <span title="Đang nói" style={{ display: 'inline-flex', color: 'var(--badge-emerald-text)' }}>
                          <AudioLines size={isCompact ? 10 : 12} />
                        </span>
                      )}
                      {isLecturer && <Star size={11} color="var(--status-warning)" />}
                      {isMuted && <MicOff size={11} color="var(--status-danger)" />}
                      {isPinned && (
                        <span title="Đang ghim cố định" style={{ display: 'inline-flex', color: 'var(--accent-primary)' }}>
                          <Pin size={10} />
                        </span>
                      )}
                      {isPinned && (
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
                            lineHeight: 1.15,
                          }}
                          title={p ? `${p.name} (${p.id})` : pid}
                        >
                          {p?.name || pid}
                        </div>
                        {!isCompact && (
                          <div
                            style={{
                              fontSize: 10,
                              color: isSpeaking
                                ? 'var(--badge-emerald-text)'
                                : p?.online
                                  ? 'var(--text-muted)'
                                  : 'var(--text-dim)',
                              fontWeight: isSpeaking ? 600 : 400,
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {isPickedCell
                              ? 'Chạm ô khác để hoán đổi'
                              : isSpeaking
                                ? 'Đang nói'
                                : p?.online
                                  ? isPinned
                                    ? `${p.protocol || 'Đã kết nối'} · Đã ghim`
                                    : `${p.protocol || 'Đã kết nối'} · Tự động`
                                  : 'Chưa kết nối trong phòng'}
                          </div>
                        )}
                      </>
                    ) : (
                      <div
                        style={{
                          fontSize: isCompact ? 10 : 11,
                          color: isTouchTarget ? 'var(--text-accent)' : 'var(--text-dim)',
                          fontWeight: isTouchTarget ? 700 : 500,
                          lineHeight: 1.15,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {isTouchTarget
                          ? `Chạm để đặt vào #${idx + 1}`
                          : isHover
                            ? `Thả để đặt vào #${idx + 1}`
                            : touchMode
                              ? 'Chạm để đặt người'
                              : 'Trống'}
                      </div>
                    )}
                  </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
      )}

      {!compact && overflowParts.length > 0 && (
        <div
          style={{
            padding: '5px 8px',
            borderTop: '1px solid var(--border-subtle)',
            backgroundColor: 'var(--surface-sub)',
            display: 'flex',
            alignItems: 'center',
            gap: 5,
            flexWrap: 'nowrap',
            overflowX: 'auto',
          }}
        >
          <span style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
            Ngoài sân khấu ({overflowParts.length}):
          </span>
          {overflowParts.slice(0, 24).map((p) => {
            const isPicked = touchPick?.kind === 'participant' && touchPick.id === p.id;
            return (
              <div
                key={p.id}
                role="button"
                tabIndex={0}
                draggable={!touchMode}
                onDragStart={(e) => !touchMode && setDrag(e, { kind: 'participant', id: p.id, conf: String(conf?.id || ''), label: p.name || p.id })}
                onClick={() => {
                  if (!touchMode) return;
                  if (isPicked) onTouchPick?.(null);
                  else onTouchPick?.({ kind: 'participant', id: p.id, conf: String(conf?.id || ''), label: p.name || p.id });
                }}
                onKeyDown={(e) => {
                  if (!touchMode || (e.key !== 'Enter' && e.key !== ' ')) return;
                  e.preventDefault();
                  if (isPicked) onTouchPick?.(null);
                  else onTouchPick?.({ kind: 'participant', id: p.id, conf: String(conf?.id || ''), label: p.name || p.id });
                }}
                className={`ops-btn ops-btn--xs${isPicked ? ' ops-btn--amber' : ''}`}
                style={{ cursor: touchMode ? 'pointer' : 'grab', maxWidth: 160, userSelect: 'none' }}
                title={touchMode ? `Chạm để chọn ${p.name || p.id}` : `Kéo ${p.name || p.id} lên ô sân khấu để ghim`}
              >
                {p.speaking && <AudioLines size={10} color="var(--badge-emerald-text)" />}
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name || p.id}</span>
              </div>
            );
          })}
          {overflowParts.length > 24 && (
            <span style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>+{overflowParts.length - 24} điểm cầu khác</span>
          )}
        </div>
      )}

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
          title={pinnedCount === 1 ? 'Bỏ ghim ô bố cục' : 'Bỏ ghim tất cả các ô'}
          message={
            pinnedCount === 1
              ? 'Bạn có chắc muốn bỏ ghim ô đang cố định để hệ thống tự động sắp xếp lại bố cục?'
              : `Bạn có chắc muốn bỏ ghim tất cả ${pinnedCount} ô đang cố định để hệ thống tự động sắp xếp lại bố cục?`
          }
          confirmLabel={pinnedCount === 1 ? 'Bỏ ghim' : 'Bỏ ghim tất cả'}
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
  panel: { padding: '5px 6px 6px', display: 'flex', flexDirection: 'column', gap: 5, flexShrink: 0 },
  kpiBar: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' },
  kpiLeft: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  kpiRight: { display: 'flex', alignItems: 'center', gap: 6 },
  kpiMeta: { fontSize: 11.5, color: 'var(--text-secondary)' },
  kpiHint: { display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11, color: 'var(--text-muted)' },
  stageWrap: {
    padding: 4,
    backgroundColor: 'var(--surface-stage)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  },
  canvas: {
    position: 'relative',
    width: '100%',
    height: 205,
    overflow: 'hidden',
    backgroundColor: 'transparent',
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
