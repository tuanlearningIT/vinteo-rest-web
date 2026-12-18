import {
  memo,
  useEffect,
  type FC,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  AudioLines,
  EyeOff,
  GripVertical,
  Hand,
  Loader2,
  Mic,
  MicOff,
  Monitor,
  MonitorOff,
  PhoneOff,
  Pin,
  RefreshCw,
  SlidersHorizontal,
  Star,
  Trash2,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { StatusDot, type DotState } from '@/components/StatusDot';
import { useSharedSecondClock } from '@/hooks/useSharedSecondClock';
import type { ParticipantInfo } from '@/types/vinteo';
import { setDrag } from '@/utils/dnd';
import { formatDuration } from '@/utils/formatters';
import { fmtKbps, lossColor, participantGroupStyles as styles } from './participantGroupStyles';

const durationAnchors = new Map<string, { baseSec: number; anchorAt: number }>();
const MAX_DURATION_ANCHORS = 2000;

const ParticipantDurationCell: FC<{
  anchorKey: string;
  online: boolean;
  durationSec?: number | null;
}> = memo(({ anchorKey, online, durationSec }) => {
  const active = online && durationSec != null && Number.isFinite(durationSec) && durationSec >= 0;
  const nowSec = useSharedSecondClock(!active);

  useEffect(() => {
    if (!active) {
      durationAnchors.delete(anchorKey);
      return;
    }
    const baseSec = Math.floor(durationSec);
    const prev = durationAnchors.get(anchorKey);
    if (!prev || prev.baseSec !== baseSec) {
      if (durationAnchors.size >= MAX_DURATION_ANCHORS) {
        const firstKey = durationAnchors.keys().next().value;
        if (firstKey !== undefined) durationAnchors.delete(firstKey);
      }
      durationAnchors.set(anchorKey, { baseSec, anchorAt: Math.floor(Date.now() / 1000) });
    }
  }, [anchorKey, active, durationSec]);

  if (!active) {
    return (
      <td className="ops-mono ops-tabular" style={{ color: 'var(--text-muted)', whiteSpace: 'nowrap', width: 72, minWidth: 72 }}>
        —
      </td>
    );
  }

  const baseSec = Math.floor(durationSec);
  const anchor = durationAnchors.get(anchorKey);
  const elapsed = anchor && anchor.baseSec === baseSec ? Math.max(0, nowSec - anchor.anchorAt) : 0;
  const displaySec = baseSec + elapsed;

  return (
    <td className="ops-mono ops-tabular" style={{ color: 'var(--text-muted)', whiteSpace: 'nowrap', width: 72, minWidth: 72 }}>
      {formatDuration(displaySec)}
    </td>
  );
});

export interface ParticipantRowProps {
  p: ParticipantInfo;
  confId: string;
  confActive: boolean;
  isSel: boolean;
  cellIdx: number;
  isPinnedCell?: boolean;
  totalSlots: number;
  hasQuickPlace: boolean;
  isTouchPicked: boolean;
  isCallingRow: boolean;
  pendingAction?: string;
  isPending: boolean;
  touchMode: boolean;
  onToggleOne: (id: string, shiftKey?: boolean) => void;
  onRowContextMenu: (e: ReactMouseEvent<HTMLTableRowElement>, p: ParticipantInfo, isSel: boolean) => void;
  onRowPointerDown: (e: ReactPointerEvent<HTMLTableRowElement>, pid: string) => void;
  onRowPointerMove: (e: ReactPointerEvent<HTMLTableRowElement>) => void;
  onRowPointerCancel: () => void;
  onRowClick: (e: ReactMouseEvent<HTMLTableRowElement>, p: ParticipantInfo, isTouchPicked: boolean) => void;
  onOpenPinMenu: (pid: string, label: string, rect: DOMRect) => void;
  onRowAction: (action: string, ids: string[], on?: boolean) => void;
  onCancelCalling?: (id: string) => void;
  onOpenAdvanced?: (p: ParticipantInfo) => void;
}

export const ParticipantRow: FC<ParticipantRowProps> = memo(
  ({
    p,
    confId,
    confActive,
    isSel,
    cellIdx,
    isPinnedCell = false,
    totalSlots,
    hasQuickPlace,
    isTouchPicked,
    isCallingRow,
    pendingAction,
    isPending,
    touchMode,
    onToggleOne,
    onRowContextMenu,
    onRowPointerDown,
    onRowPointerMove,
    onRowPointerCancel,
    onRowClick,
    onOpenPinMenu,
    onRowAction,
    onCancelCalling,
    onOpenAdvanced,
  }) => {
    const { t } = useTranslation();
    const m = p.media || {};
    const st = p.stats;
    const rxRes = st?.rxResolution || st?.videoRx || null;
    const txRes = st?.txResolution || st?.videoTx || null;
    const resText = rxRes || txRes ? `${rxRes || '–'} / ${txRes || '–'}` : '—';
    const fpsText =
      st?.rxFPS != null || st?.txFPS != null
        ? `${st.rxFPS ?? '–'}/${st.txFPS ?? '–'}`
        : st?.fps != null
          ? String(st.fps)
          : '—';
    const brText =
      st?.rxBitrate != null || st?.txBitrate != null
        ? `${fmtKbps(st.rxBitrate)}/${fmtKbps(st.txBitrate)}`
        : '—';
    const maxLoss =
      st?.rxLossPct != null || st?.txLossPct != null
        ? Math.max(st.rxLossPct ?? 0, st.txLossPct ?? 0)
        : null;
    const lossText =
      st?.rxLossPct != null || st?.txLossPct != null
        ? `${st.rxLossPct ?? 0}%/${st.txLossPct ?? 0}%`
        : '—';
    const dur = st?.durationSec ?? p.duration;

    const rowCls = [
      isSel ? 'rmx-row--selected' : p.speaking ? 'rmx-row--speaking' : '',
      !p.online ? 'rmx-row--disconnected' : '',
    ]
      .filter(Boolean)
      .join(' ');

    const dotState: DotState = !p.online
      ? 'disconnected'
      : maxLoss != null && maxLoss >= 5
        ? 'error'
        : maxLoss != null && maxLoss >= 1
          ? 'warning'
          : 'online';
    const statusLabel = !p.online
      ? t('participants.statusDisconnected')
      : dotState === 'error'
        ? t('participants.statusWeak')
        : dotState === 'warning'
          ? t('participants.statusWarning')
          : t('participants.statusConnected');
    const statusColor = !p.online
      ? 'var(--text-muted)'
      : dotState === 'error'
        ? 'var(--badge-red-text)'
        : dotState === 'warning'
          ? 'var(--badge-amber-text)'
          : 'var(--text-success)';

    const isDisconnecting = pendingAction === 'disconnect';
    const isCallingPending = !p.online && pendingAction === 'call';
    const canDragRow = !touchMode && !isCallingRow && !isDisconnecting;

    return (
      <tr
        className={rowCls}
        style={
          isTouchPicked
            ? { outline: '1px solid var(--accent-primary)', backgroundColor: 'var(--surface-tab-active)', cursor: 'pointer' }
            : touchMode
              ? { cursor: 'pointer' }
              : undefined
        }
        onContextMenu={(e) => onRowContextMenu(e, p, isSel)}
        onPointerDown={(e) => onRowPointerDown(e, p.id)}
        onPointerMove={onRowPointerMove}
        onPointerUp={onRowPointerCancel}
        onPointerCancel={onRowPointerCancel}
        onClick={(e) => onRowClick(e, p, isTouchPicked)}
      >
        <td style={{ textAlign: 'center' }}>
          <input
            type="checkbox"
            checked={isSel}
            onChange={() => {}}
            onClick={(e) => {
              e.stopPropagation();
              onToggleOne(p.id, e.shiftKey);
            }}
            title={t('participants.selectRowTitle')}
          />
        </td>
        <td>
          <div
            draggable={canDragRow}
            onDragStart={(e) => {
              if (!canDragRow) {
                e.preventDefault();
                return;
              }
              e.stopPropagation();
              setDrag(e, { kind: 'participant', id: p.id, conf: confId, label: p.name || p.id });
            }}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 5,
              minWidth: 0,
              cursor: canDragRow ? 'grab' : undefined,
              userSelect: canDragRow ? 'none' : undefined,
            }}
            title={canDragRow ? t('participants.dragToStageTitle', { name: p.name || p.id }) : undefined}
          >
            {canDragRow && <GripVertical size={11} color="var(--text-dim)" style={{ flexShrink: 0 }} />}
            <span style={{ fontWeight: 700, whiteSpace: 'nowrap' }}>{p.name || p.id}</span>
            {p.speaking && (
              <span title={t('participants.speakingBadge')} style={{ display: 'inline-flex', color: 'var(--badge-emerald-text)', flexShrink: 0 }}>
                <AudioLines size={12} />
              </span>
            )}
            {p.hidden && (
              <span className="ops-badge" style={{ fontSize: 9.5, gap: 2 }} title={t('participants.hiddenTitle')}>
                <EyeOff size={9} color="var(--icon-amber)" /> {t('participants.hiddenBadge')}
              </span>
            )}
            {p.isLecturer && <span className="ops-badge ops-badge--amber">{t('participants.lecturerBadge')}</span>}
            {p.presenting && <span className="ops-badge ops-badge--sky">{t('participants.presentingBadge')}</span>}
            {p.requestingFloor && (
              <span style={{ display: 'inline-flex', alignItems: 'stretch', flexShrink: 0 }}>
                <button
                  type="button"
                  className="ops-btn ops-btn--xs ops-btn--amber-tint"
                  style={{
                    height: 18,
                    padding: '0 4px',
                    fontSize: 10,
                    borderTopRightRadius: 0,
                    borderBottomRightRadius: 0,
                    borderRight: 'none',
                  }}
                  title={t('participants.giveFloorTitle')}
                  onClick={(e) => {
                    e.stopPropagation();
                    onRowAction('giveFloor', [p.id], true);
                  }}
                >
                  <Hand size={10} color="var(--icon-amber)" />
                </button>
                <button
                  type="button"
                  className="ops-btn ops-btn--xs ops-btn--amber-tint"
                  style={{
                    height: 18,
                    padding: '0 3px',
                    fontSize: 10,
                    borderTopLeftRadius: 0,
                    borderBottomLeftRadius: 0,
                    borderLeft: '1px solid var(--badge-amber-border)',
                  }}
                  aria-label={t('participants.dismissFloorAria', { name: p.name || p.id })}
                  title={t('participants.dismissFloorTitle')}
                  onClick={(e) => {
                    e.stopPropagation();
                    onRowAction('dismissFloor', [p.id], false);
                  }}
                >
                  <X size={9} color="var(--text-muted)" />
                </button>
              </span>
            )}
          </div>
        </td>
        <td style={{ whiteSpace: 'nowrap', fontSize: 10.5, color: p.role === 'chair' || p.isModerator ? 'var(--text-accent)' : 'var(--text-muted)' }}>
          {p.role === 'chair' || p.isModerator
            ? t('participants.chairBadge')
            : p.isLecturer
              ? t('participants.lecturerBadge')
              : t('participants.memberBadge')}
        </td>
        <td style={{ whiteSpace: 'nowrap' }}>
          {isDisconnecting ? (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontWeight: 600, color: 'var(--badge-red-text)', whiteSpace: 'nowrap' }}>
              <Loader2 size={11} className="ops-spin" />
              <span>{t('participants.disconnectingStatus')}</span>
            </span>
          ) : isCallingRow || isCallingPending ? (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontWeight: 600, color: 'var(--text-accent)', whiteSpace: 'nowrap' }}>
              <Loader2 size={11} className="ops-spin" />
              <span>{t('participants.callingStatus')}</span>
            </span>
          ) : (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontWeight: 600, whiteSpace: 'nowrap' }}>
              <StatusDot state={dotState} size={6} title={statusLabel} />
              <span style={{ color: statusColor }}>{statusLabel}</span>
            </span>
          )}
        </td>
        <td className="ops-mono" style={{ color: 'var(--text-muted)', textTransform: 'uppercase', whiteSpace: 'nowrap' }}>{p.protocol || '—'}</td>
        <td className="ops-mono" style={{ color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>{p.id}</td>
        <td className="ops-mono" style={{ fontSize: 10.5, color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
          {p.online ? `${st?.videoCodec || 'H264High'} / ${st?.audioCodec || 'Opus'}` : '—'}
        </td>
        <td className="ops-mono ops-tabular" style={{ fontSize: 10.5, color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>{p.online ? resText : '—'}</td>
        <td className="ops-mono ops-tabular" style={{ fontSize: 10.5, color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>{p.online ? fpsText : '—'}</td>
        <td className="ops-mono ops-tabular" style={{ fontSize: 10.5, color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>{p.online ? brText : '—'}</td>
        <td className="ops-mono ops-tabular" style={{ fontSize: 10.5, fontWeight: maxLoss != null && maxLoss >= 1 ? 700 : 500, color: p.online ? lossColor(maxLoss) : 'var(--text-muted)', whiteSpace: 'nowrap' }}>
          {p.online ? lossText : '—'}
        </td>
        <td className="ops-mono ops-tabular" style={{ fontSize: 10.5, color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
          {p.online ? `${st?.jitterMs ?? 0}ms / ${st?.channel || 'CH1'}` : '—'}
        </td>
        <ParticipantDurationCell anchorKey={`${confId}:${p.id}`} online={!!p.online} durationSec={dur} />
        <td style={{ textAlign: 'center' }}>
          {p.online && totalSlots > 0 && hasQuickPlace ? (
            <button
              type="button"
              className={
                cellIdx >= 0
                  ? isPinnedCell
                    ? 'ops-badge ops-badge--sky'
                    : 'ops-badge'
                  : 'ops-btn ops-btn--xs ops-btn--ghost'
              }
              style={{
                cursor: 'pointer',
                padding: cellIdx >= 0 ? '1px 5px' : '0 4px',
                height: 20,
                fontSize: 10,
                gap: 2,
              }}
              title={
                cellIdx >= 0
                  ? isPinnedCell
                    ? t('participants.pinMenuPinnedTitle', { slot: cellIdx + 1 })
                    : t('participants.pinMenuAutoTitle', { slot: cellIdx + 1 })
                  : t('participants.pinMenuAddTitle')
              }
              onClick={(e) => {
                e.stopPropagation();
                onOpenPinMenu(p.id, p.name || p.id, e.currentTarget.getBoundingClientRect());
              }}
            >
              {cellIdx >= 0 ? (
                <>
                  {isPinnedCell && <Pin size={9} color="var(--icon-indigo)" />}
                  #{cellIdx + 1}
                </>
              ) : (
                <Pin size={10} color="var(--icon-indigo)" />
              )}
            </button>
          ) : cellIdx >= 0 ? (
            <span className={isPinnedCell ? 'ops-badge ops-badge--sky' : 'ops-badge'}>
              {isPinnedCell && <Pin size={9} color="var(--icon-indigo)" />}
              #{cellIdx + 1}
            </span>
          ) : (
            <span style={{ color: 'var(--text-dim)' }}>—</span>
          )}
        </td>
        <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
            {!p.online ? (
              isDisconnecting ? (
                <button type="button" className="ops-btn ops-btn--xs ops-btn--red-soft" style={{ height: 22, padding: '0 7px', opacity: 0.9, cursor: 'default' }} disabled>
                  <Loader2 size={10} className="ops-spin" /> {t('participants.disconnectingShort')}
                </button>
              ) : isCallingRow ? (
                <>
                  <button type="button" className="ops-btn ops-btn--xs ops-btn--sky-soft" style={{ height: 22, padding: '0 7px', opacity: 1, cursor: 'default' }} disabled>
                    <Loader2 size={10} className="ops-spin" /> {t('participants.callingShort')}
                  </button>
                  {onCancelCalling && (
                    <button
                      type="button"
                      className="ops-btn ops-btn--xs ops-btn--red-soft"
                      style={{ height: 22, padding: '0 7px' }}
                      title={t('participants.cancelCallTitle')}
                      onClick={() => onCancelCalling(String(p.id))}
                    >
                      <X size={10} /> {t('common.cancel')}
                    </button>
                  )}
                </>
              ) : isCallingPending ? (
                <button type="button" className="ops-btn ops-btn--xs ops-btn--sky-soft" style={{ height: 22, padding: '0 7px', opacity: 1, cursor: 'default' }} disabled>
                  <Loader2 size={10} className="ops-spin" /> {t('participants.callingShort')}
                </button>
              ) : (
                <button type="button" className="ops-btn ops-btn--xs ops-btn--emerald-soft" style={{ height: 22, padding: '0 7px' }} disabled={!confActive || isPending} onClick={() => onRowAction('call', [p.id], true)}>
                  <RefreshCw size={10} /> {t('participants.redialBtn')}
                </button>
              )
            ) : (
              <>
                <button
                  type="button"
                  className="ops-icon-btn"
                  disabled={isPending}
                  style={{
                    ...styles.rowActBtn,
                    ...(p.isLecturer
                      ? {
                          borderColor: 'var(--icon-amber)',
                        }
                      : undefined),
                  }}
                  title={p.isLecturer ? t('participants.lecturerOnTitle') : t('participants.lecturerOffTitle')}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onRowAction('lecturer', [p.id], !p.isLecturer);
                  }}
                >
                  <Star
                    size={12}
                    color={p.isLecturer ? 'var(--icon-amber)' : 'var(--text-dim)'}
                    fill="none"
                  />
                </button>
                <button type="button" className="ops-icon-btn" disabled={isPending} style={{ ...styles.rowActBtn, ...(!m.mic ? styles.rowActOff : {}) }} title={m.mic ? t('participants.micOnTitle') : t('participants.micOffTitle')} onClick={() => onRowAction('mic', [p.id], !m.mic)}>
                  {m.mic ? <Mic size={12} color="var(--icon-emerald)" /> : <MicOff size={12} />}
                </button>
                <button type="button" className="ops-icon-btn" disabled={isPending} style={{ ...styles.rowActBtn, ...(!m.camera ? styles.rowActOff : {}) }} title={m.camera ? t('participants.camOnTitle') : t('participants.camOffTitle')} onClick={() => onRowAction('camera', [p.id], !m.camera)}>
                  {m.camera ? <Video size={12} color="var(--icon-emerald)" /> : <VideoOff size={12} />}
                </button>
                <button type="button" className="ops-icon-btn" disabled={isPending} style={{ ...styles.rowActBtn, ...(!m.audioOut ? styles.rowActOff : {}) }} title={m.audioOut ? t('participants.audioOnTitle') : t('participants.audioOffTitle')} onClick={() => onRowAction('audioOut', [p.id], !m.audioOut)}>
                  {m.audioOut ? <Volume2 size={12} color="var(--icon-emerald)" /> : <VolumeX size={12} />}
                </button>
                <button type="button" className="ops-icon-btn" disabled={isPending} style={{ ...styles.rowActBtn, ...(!m.videoOut ? styles.rowActOff : {}) }} title={m.videoOut ? t('participants.videoOnTitle') : t('participants.videoOffTitle')} onClick={() => onRowAction('videoOut', [p.id], !m.videoOut)}>
                  {m.videoOut ? <Monitor size={12} color="var(--icon-teal)" /> : <MonitorOff size={12} />}
                </button>
                {onOpenAdvanced && (
                  <button
                    type="button"
                    className="ops-icon-btn"
                    style={styles.rowActBtn}
                    title={t('participants.advancedTitle')}
                    onClick={() => onOpenAdvanced(p)}
                  >
                    <SlidersHorizontal size={11} color="var(--icon-indigo)" />
                  </button>
                )}
                <button type="button" className="ops-btn ops-btn--xs ops-btn--red-soft" disabled={isPending} style={styles.rowActBtn} title={t('participants.disconnectTitle')} onClick={() => onRowAction('disconnect', [p.id], false)}>
                  <PhoneOff size={12} />
                </button>
              </>
            )}
            <button type="button" className="ops-icon-btn" disabled={isPending} style={styles.rowActBtn} title={t('participants.removeTitle')} onClick={() => onRowAction('remove', [p.id], false)}>
              <Trash2 size={11} color="var(--icon-red)" />
            </button>
          </div>
        </td>
      </tr>
    );
  }
);
