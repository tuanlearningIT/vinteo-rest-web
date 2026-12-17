import { memo, useEffect, useMemo, useRef, useState, type CSSProperties, type DragEvent, type FC, type MouseEvent as ReactMouseEvent } from 'react';
import { ArrowLeftRight, AudioLines, MicOff, Pin, Search, Star, Trash2, UserPlus, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { ContextMenu, useContextMenu } from '@/components/context-menu';
import { buildStageSlotMenuItems } from '@/components/context-menu/contextMenuActions';
import { RmxModal } from '@/components/RmxModal';
import { MOSAICS, type ConferenceDetail, type ConferenceSummary, type DragPayload, type ParticipantInfo } from '@/types/vinteo';
import { allowDrop, clearDrag, getDrag, hasDragPayload, hasGroupDragPayload, setDrag } from '@/utils/dnd';
import { resolveStageSlots, type ResolvedStageResult } from '@/utils/participantList';

const EMPTY_SLOTS: Array<string | null> = [];
const PICKER_PAGE_STEP = 60;

export interface SlotStageViewProps {
  conf: ConferenceSummary | null;
  detail: ConferenceDetail | null;
  parts: ParticipantInfo[];
  resolvedStage?: ResolvedStageResult;
  compact?: boolean;
  expanded?: boolean;
  stageHeight?: number | null;
  touchMode?: boolean;
  touchPick?: DragPayload | null;
  onTouchPick?: (payload: DragPayload | null) => void;
  onPlace?: (idx: number, source: Record<string, unknown>, label?: string) => void;
  onClear?: (idx: number) => void;
  onSwap?: (a: number, b: number) => void;
  onClearAll?: () => void;
  onMosaic?: (code: string) => void;
  onAction?: (action: string, ids: string[], on?: boolean) => void | Promise<void>;
  onOpenInvite?: () => void;
  onOpenAdvanced?: (p: ParticipantInfo) => void;
  onShowTiter?: (p: ParticipantInfo) => void;
  backgroundUrl?: string;
  say?: (msg: string, level?: 'info' | 'warn' | 'error') => void;
}

const SlotStageViewComponent: FC<SlotStageViewProps> = ({
  conf,
  detail,
  parts,
  resolvedStage,
  compact = false,
  expanded = false,
  stageHeight = null,
  touchMode = false,
  touchPick = null,
  onTouchPick,
  onPlace,
  onClear,
  onSwap,
  onClearAll,
  onAction,
  onOpenInvite,
  onOpenAdvanced,
  onShowTiter,
  backgroundUrl,
  say,
}) => {
  const { t } = useTranslation();
  const [overIdx, setOverIdx] = useState<number | null>(null);
  const [pickerCellIdx, setPickerCellIdx] = useState<number | null>(null);
  const [pickerQuery, setPickerQuery] = useState('');
  const [pickerLimit, setPickerLimit] = useState(PICKER_PAGE_STEP);
  const [cellMenuIdx, setCellMenuIdx] = useState<number | null>(null);
  const { menuState, openMenu, closeMenu } = useContextMenu();

  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const holdFiredRef = useRef(false);

  const code = detail?.layout?.mosaic ?? null;
  const mosaic = code ? MOSAICS[code] ?? null : null;
  const cells = detail?.layout?.cells ?? EMPTY_SLOTS;
  const onScreen = detail?.layout?.onScreen ?? EMPTY_SLOTS;
  const byId = useMemo(() => {
    const m = new Map<string, ParticipantInfo>();
    for (let i = 0; i < parts.length; i++) m.set(parts[i].id, parts[i]);
    return m;
  }, [parts]);
  const totalSlots = mosaic?.cells?.length || 0;

  const computedStage = useMemo(
    () => resolvedStage ?? resolveStageSlots(parts, cells, onScreen, totalSlots),
    [resolvedStage, parts, cells, onScreen, totalSlots]
  );
  const { resolvedSlots, overflowParts, onlineCount } = computedStage;
  const hasAnyPinned = useMemo(() => cells.some(Boolean), [cells]);

  const pickerMatches = useMemo(() => {
    if (pickerCellIdx === null) return [];
    const q = pickerQuery.trim().toLowerCase();
    const out: ParticipantInfo[] = [];
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      if (q && !(p.name || '').toLowerCase().includes(q) && !String(p.id).toLowerCase().includes(q)) continue;
      out.push(p);
    }
    return out;
  }, [pickerCellIdx, pickerQuery, parts]);

  const pickerDisplayed = useMemo(
    () => pickerMatches.slice(0, pickerLimit),
    [pickerMatches, pickerLimit]
  );
  const hasMorePicker = pickerMatches.length > pickerDisplayed.length;

  const closePickerModal = () => {
    setPickerCellIdx(null);
    setPickerQuery('');
    setPickerLimit(PICKER_PAGE_STEP);
  };

  const placePayload = (idx: number, d: DragPayload) => {
    if (d.kind === 'cell') {
      if (d.index !== idx) onSwap?.(d.index, idx);
      return;
    }
    if (!conf?.active) {
      say?.(t('stage.errInactivePin'), 'error');
      return;
    }
    if (d.kind === 'participant') {
      if (d.sourceIndex === idx) return;
      const curSlot = resolvedSlots[idx];
      if (curSlot?.pinned && curSlot.pid === d.id) return;
      onPlace?.(idx, { kind: 'participant', id: d.id }, d.label);
    }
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
      say?.(t('stage.errInactivePlace'), 'error');
      return;
    }
    setPickerCellIdx(idx);
  };

  const handleCellContextMenu = (
    e: ReactMouseEvent<HTMLDivElement>,
    idx: number,
    slot: { pid: string | null; pinned: boolean },
    p: ParticipantInfo | null
  ) => {
    const pid = slot.pid;
    openMenu(
      e,
      buildStageSlotMenuItems(idx, slot, p, {
        confActive: !!conf?.active,
        hasAnyPinned,
        onPinHere: () => {
          if (pid) onPlace?.(idx, { kind: 'participant', id: pid }, p?.name || pid);
        },
        onUnpinHere: () => onClear?.(idx),
        onPickParticipant: () => {
          if (!conf?.active) {
            say?.(t('stage.errInactivePlace'), 'error');
            return;
          }
          setPickerCellIdx(idx);
        },
        onInviteRoom: onOpenInvite,
        onClearAllPins: onClearAll,
        onMic: pid && onAction ? (on) => void onAction('mic', [pid], on) : undefined,
        onCamera: pid && onAction ? (on) => void onAction('camera', [pid], on) : undefined,
        onSetLecturer: pid && onAction ? (on) => void onAction('lecturer', [pid], on) : undefined,
        onToggleHidden: pid && onAction ? (hide) => void onAction(hide ? 'hide' : 'show', [pid], hide) : undefined,
        onShowTiter: p && onShowTiter ? () => onShowTiter(p) : undefined,
        onOpenAdvanced: p && onOpenAdvanced ? () => onOpenAdvanced(p) : undefined,
        onDisconnect: pid && onAction ? () => void onAction('disconnect', [pid], false) : undefined,
        onRedial: pid && onAction ? () => void onAction('call', [pid], true) : undefined,
      })
    );
  };

  if (compact) return null;

  return (
    <section
      className="ops-panel border-y-0"
      style={
        expanded
          ? { ...styles.panel, borderTop: 'none', borderBottom: 'none', flex: '1 1 0', flexShrink: undefined, minHeight: 0 }
          : stageHeight !== null
            ? { ...styles.panel, borderTop: 'none', borderBottom: 'none', height: '100%', minHeight: 0, overflow: 'hidden' }
            : { ...styles.panel, borderTop: 'none', borderBottom: 'none' }
      }
    >
      <div
        data-testid="stage-backdrop"
        style={{
          ...(expanded || stageHeight !== null
            ? { ...styles.stageWrap, flex: 1, minHeight: 0, overflow: 'hidden', alignItems: 'stretch' }
            : styles.stageWrap),
          ...(backgroundUrl
            ? {
                backgroundImage: `linear-gradient(color-mix(in srgb, var(--surface-panel) 16%, transparent), color-mix(in srgb, var(--surface-panel) 22%, transparent)), url(${backgroundUrl})`,
                backgroundSize: 'cover',
                backgroundPosition: 'center',
              }
            : undefined),
        }}
      >
        {!mosaic || mosaic.auto ? (
          <div
            style={
              backgroundUrl
                ? {
                    ...styles.autoBox,
                    backgroundColor: 'color-mix(in srgb, var(--surface-panel) 78%, transparent)',
                    backdropFilter: 'blur(6px)',
                    borderRadius: 10,
                    border: '1px solid var(--border-default)',
                  }
                : styles.autoBox
            }
          >
            <div style={{ fontWeight: 700, fontSize: 13, color: 'var(--text-primary)' }}>
              {t('stage.autoTitle')}
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 4 }}>
              {t('stage.autoDesc', { online: onlineCount })}
            </div>
          </div>
        ) : (
          <div
            className={expanded ? 'ops-stage-canvas--expanded' : undefined}
            style={{
              ...styles.canvas,
              height:
                expanded || stageHeight !== null
                  ? '100%'
                  : Math.min(320, Math.max(205, Math.round(28 / Math.max(0.05, Math.min(...mosaic.cells.map((c) => c.h)))))),
            }}
          >
            {mosaic.cells.map((rect, idx) => {
              const slot = resolvedSlots[idx] || { pid: null, pinned: false, source: 'empty' as const };
              const pid = slot.pid;
              const isPinned = slot.pinned;
              const p = pid ? byId.get(pid) ?? null : null;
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
                  data-testid={`stage-slot-${idx + 1}`}
                  data-slot-occupied={pid ? 'true' : 'false'}
                  draggable={!touchMode && !!pid}
                  title={
                    pid
                      ? t('stage.slotOccupiedTitle', { name: p?.name || pid })
                      : t('stage.slotEmptyTitle', { num: idx + 1 })
                  }
                  onContextMenu={(e) => handleCellContextMenu(e, idx, slot, p)}
                  onDoubleClick={() => {
                    if (touchMode || pid) return;
                    if (!conf?.active) {
                      say?.(t('stage.errInactivePlace'), 'error');
                      return;
                    }
                    setPickerCellIdx(idx);
                  }}
                  onDragStart={(e) => {
                    if (touchMode || !pid) return;
                    if (isPinned) {
                      setDrag(e, { kind: 'cell', index: idx, label: p?.name || pid });
                    } else {
                      setDrag(e, { kind: 'participant', id: pid, conf: String(conf?.id || ''), label: p?.name || pid, sourceIndex: idx });
                    }
                  }}
                  onDragEnter={(e) => {
                    if (!hasDragPayload(e) || hasGroupDragPayload(e)) return;
                    allowDrop(e);
                    if (overIdx !== idx) setOverIdx(idx);
                  }}
                  onDragOver={(e) => {
                    if (!hasDragPayload(e) || hasGroupDragPayload(e)) return;
                    allowDrop(e);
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
                        : backgroundUrl
                          ? isSpeaking
                            ? 'color-mix(in srgb, var(--status-success) 16%, color-mix(in srgb, var(--surface-panel) 62%, transparent))'
                            : pid
                              ? 'color-mix(in srgb, var(--surface-panel) 62%, transparent)'
                              : 'color-mix(in srgb, var(--surface-panel) 34%, transparent)'
                          : isSpeaking
                            ? 'color-mix(in srgb, var(--status-success) 10%, var(--surface-stage-tile))'
                            : pid
                              ? 'var(--surface-stage-tile)'
                              : 'var(--surface-stage-tile-empty)',
                    ...(backgroundUrl ? { backdropFilter: 'blur(2px)' } : undefined),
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
                          {t('stage.emptyLabel')}
                        </span>
                      ) : null}
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 2, flexShrink: 0 }}>
                        {isSpeaking && <AudioLines size={9} color="var(--badge-emerald-text)" />}
                        {isMuted && <MicOff size={9} color="var(--status-danger)" />}
                        {isPinned && (
                          <button
                            type="button"
                            style={{ ...styles.unpinBtn, width: 13, height: 13 }}
                            title={t('stage.unpinSlotTitle', { num: idx + 1 })}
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
                      {isMain ? t('stage.mainSlotPrefix', { num: idx + 1 }) : `#${idx + 1}`}
                    </span>

                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                      {isSpeaking && (
                        <span title={t('stage.speakingTitle')} style={{ display: 'inline-flex', color: 'var(--badge-emerald-text)' }}>
                          <AudioLines size={isCompact ? 10 : 12} />
                        </span>
                      )}
                      {isLecturer && <Star size={11} color="var(--status-warning)" />}
                      {isMuted && <MicOff size={11} color="var(--status-danger)" />}
                      {isPinned && (
                        <span title={t('stage.pinnedFixedTitle')} style={{ display: 'inline-flex', color: 'var(--accent-primary)' }}>
                          <Pin size={10} />
                        </span>
                      )}
                      {isPinned && (
                        <button
                          type="button"
                          style={touchMode ? { ...styles.unpinBtn, width: 24, height: 24 } : styles.unpinBtn}
                          title={t('stage.unpinSlotTitle', { num: idx + 1 })}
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
                            title={
                              isPickedCell
                                ? t('stage.touchSwapHint')
                                : isSpeaking
                                  ? t('stage.speakingTitle')
                                  : p?.online
                                    ? isPinned
                                      ? t('stage.connectedPinned', { proto: p.protocol || t('stage.connectedLabel') })
                                      : t('stage.connectedAuto', { proto: p.protocol || t('stage.connectedLabel') })
                                    : t('stage.disconnectedInRoom')
                            }
                          >
                            {isPickedCell
                              ? t('stage.touchSwapHint')
                              : isSpeaking
                                ? t('stage.speakingTitle')
                                : p?.online
                                  ? isPinned
                                    ? t('stage.connectedPinned', { proto: p.protocol || t('stage.connectedLabel') })
                                    : t('stage.connectedAuto', { proto: p.protocol || t('stage.connectedLabel') })
                                  : t('stage.disconnectedInRoom')}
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
                        title={
                          isTouchTarget
                            ? t('stage.touchPlaceSlot', { num: idx + 1 })
                            : isHover
                              ? t('stage.dropPlaceSlot', { num: idx + 1 })
                              : touchMode
                                ? t('stage.touchTapToPlace')
                                : t('stage.emptyLabel')
                        }
                      >
                        {isTouchTarget
                          ? t('stage.touchPlaceSlot', { num: idx + 1 })
                          : isHover
                            ? t('stage.dropPlaceSlot', { num: idx + 1 })
                            : touchMode
                              ? t('stage.touchTapToPlace')
                              : t('stage.emptyLabel')}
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

      {overflowParts.length > 0 && (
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
            {t('stage.overflowHeading', { count: overflowParts.length })}
          </span>
          {overflowParts.slice(0, 16).map((p) => {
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
                title={
                  touchMode
                    ? t('stage.overflowTouchTitle', { name: p.name || p.id })
                    : t('stage.overflowDragTitle', { name: p.name || p.id })
                }
              >
                {p.speaking && <AudioLines size={10} color="var(--badge-emerald-text)" />}
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name || p.id}</span>
              </div>
            );
          })}
          {overflowParts.length > 16 && (
            <span style={{ fontSize: 10.5, color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
              {t('stage.overflowMore', { count: overflowParts.length - 16 })}
            </span>
          )}
        </div>
      )}

      {/* Picker Modal: pick participant to assign to slot #N */}
      {pickerCellIdx !== null && (
        <RmxModal
          title={
            <>
              <UserPlus size={14} color="var(--text-accent)" />
              {t('stage.pickModalTitle', { num: pickerCellIdx + 1 })}
            </>
          }
          ariaLabel={t('stage.pickModalTitle', { num: pickerCellIdx + 1 })}
          width={440}
          closeOnBackdrop
          onClose={closePickerModal}
          bodyStyle={{ padding: 0, display: 'flex', flexDirection: 'column', maxHeight: '65vh', overflow: 'hidden' }}
          footer={
            <button type="button" className="ops-btn ops-btn--sm" onClick={closePickerModal}>
              {t('common.close')}
            </button>
          }
        >
          <div
            data-testid="slot-picker-search"
            style={{
              padding: '8px 10px',
              borderBottom: '1px solid var(--border-subtle)',
              backgroundColor: 'var(--surface-sub)',
              flexShrink: 0,
            }}
          >
            <div className="ops-search-box" style={{ height: 30, backgroundColor: 'var(--surface-panel)' }}>
              <Search size={12} color="var(--text-dim)" />
              <input
                className="ops-bare-input"
                placeholder={t('stage.pickSearchPlaceholder', { count: parts.length })}
                aria-label={t('stage.pickSearchAria')}
                value={pickerQuery}
                onChange={(e) => {
                  setPickerQuery(e.target.value);
                  setPickerLimit(PICKER_PAGE_STEP);
                }}
              />
              {pickerQuery && (
                <button
                  type="button"
                  className="ops-search-clear"
                  aria-label={t('stage.pickClearSearchAria')}
                  onClick={() => {
                    setPickerQuery('');
                    setPickerLimit(PICKER_PAGE_STEP);
                  }}
                >
                  <X size={11} />
                </button>
              )}
            </div>
          </div>
          <div
            data-testid="slot-picker-list"
            style={{
              flex: 1,
              minHeight: 0,
              overflowY: 'auto',
              padding: '8px 10px',
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
            }}
          >
            {pickerDisplayed.length === 0 ? (
              <div style={{ padding: 20, textAlign: 'center', fontSize: 12.5, color: 'var(--text-muted)' }}>
                {t('stage.pickEmpty')}
              </div>
            ) : (
              <>
                {pickerDisplayed.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className="ops-btn"
                    style={{ justifyContent: 'space-between', minHeight: 38, padding: '6px 12px', width: '100%', flexShrink: 0 }}
                    onClick={() => {
                      onPlace?.(pickerCellIdx, { kind: 'participant', id: p.id }, p.name || p.id);
                      closePickerModal();
                    }}
                  >
                    <span
                      style={{ fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                      title={p.name || p.id}
                    >
                      {p.name || p.id}
                    </span>
                    <span className={`ops-badge ${p.online ? 'ops-badge--emerald' : ''}`}>
                      {p.online ? t('stage.pickStatusOnline') : t('stage.pickStatusOffline')}
                    </span>
                  </button>
                ))}
                {hasMorePicker && (
                  <div
                    data-testid="slot-picker-more"
                    style={{
                      marginTop: 2,
                      paddingTop: 8,
                      borderTop: '1px solid var(--border-subtle)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      fontSize: 11,
                      color: 'var(--text-muted)',
                      flexShrink: 0,
                    }}
                  >
                    <span>
                      {t('stage.pickShowingCount', { shown: pickerDisplayed.length, total: pickerMatches.length })}
                    </span>
                    <button
                      type="button"
                      className="ops-btn ops-btn--sm"
                      onClick={() => setPickerLimit((n) => n + PICKER_PAGE_STEP)}
                    >
                      {t('stage.pickShowMore')}
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </RmxModal>
      )}

      {/* Touch Cell Action Sheet */}
      {cellMenuIdx !== null && (
        <RmxModal
          title={t('stage.touchMenuTitle', { num: cellMenuIdx + 1 })}
          ariaLabel={t('stage.touchMenuTitle', { num: cellMenuIdx + 1 })}
          width={340}
          closeOnBackdrop
          onClose={() => setCellMenuIdx(null)}
          bodyStyle={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}
        >
          <button
            type="button"
            className="ops-btn ops-btn--primary"
            style={{ minHeight: 42, justifyContent: 'center' }}
            onClick={() => {
              const pid = cells[cellMenuIdx];
              if (pid) onTouchPick?.({ kind: 'cell', index: cellMenuIdx, label: byId.get(pid)?.name || pid });
              setCellMenuIdx(null);
            }}
          >
            <ArrowLeftRight size={14} /> {t('stage.touchSwapBtn')}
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
            <Trash2 size={14} /> {t('stage.touchUnpinBtn', { num: cellMenuIdx + 1 })}
          </button>
        </RmxModal>
      )}

      <ContextMenu open={menuState.open} x={menuState.x} y={menuState.y} items={menuState.items} onClose={closeMenu} />
    </section>
  );
};

export const SlotStageView = memo(SlotStageViewComponent);

const styles: Record<string, CSSProperties> = {
  panel: { padding: '5px 6px 6px', display: 'flex', flexDirection: 'column', gap: 5, flexShrink: 0 },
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
