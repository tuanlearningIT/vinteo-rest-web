import { memo, useEffect, useRef, useState, type FC } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  Circle,
  LayoutTemplate,
  List,
  Loader2,
  Lock,
  Mic,
  MicOff,
  PhoneOff,
  PinOff,
  Play,
  Rows2,
  Square,
  Unlock,
  UserPlus,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { SmartLayoutPicker } from '@/components/SmartLayoutPicker';
import { getCurrentUiZoom } from '@/constants/layout';
import { Z_INDEX } from '@/styles/zIndex';
import type { ConferenceDetail, ConferenceSummary } from '@/types/vinteo';

export type PendingRoomCmd = 'lock' | 'muteGuests' | 'recording' | 'power' | 'mosaic' | 'clearAll' | null;
export type WorkspaceMode = 'list' | 'balanced' | 'stage';

export interface RoomCommandStripProps {
  effectiveConf: ConferenceSummary | null;
  detail: ConferenceDetail | null;
  isLocked: boolean;
  allGuestsMuted: boolean;
  onlineGuestCount: number;
  pendingCmd: PendingRoomCmd;
  workspaceMode: WorkspaceMode;
  onChangeWorkspaceMode: (mode: WorkspaceMode) => void;
  onOpenInvite: () => void;
  onOpenLockModal: () => void;
  onToggleMuteGuests: () => void;
  onToggleRecording: () => void;
  onStartRoom: () => void;
  onRequestEndRoom: () => void;
  onSelectMosaic: (code: string) => void;
  onClearAllSlots: () => void;
}

const MODE_OPTIONS = [
  { id: 'list', labelKey: 'room.workspaceModes.listLabel', descKey: 'room.workspaceModes.listDesc', icon: List },
  { id: 'balanced', labelKey: 'room.workspaceModes.balancedLabel', descKey: 'room.workspaceModes.balancedDesc', icon: Rows2 },
  { id: 'stage', labelKey: 'room.workspaceModes.stageLabel', descKey: 'room.workspaceModes.stageDesc', icon: LayoutTemplate },
] as const;

const RoomCommandStripComponent: FC<RoomCommandStripProps> = ({
  effectiveConf,
  detail,
  isLocked,
  allGuestsMuted,
  onlineGuestCount,
  pendingCmd,
  workspaceMode,
  onChangeWorkspaceMode,
  onOpenInvite,
  onOpenLockModal,
  onToggleMuteGuests,
  onToggleRecording,
  onStartRoom,
  onRequestEndRoom,
  onSelectMosaic,
  onClearAllSlots,
}) => {
  const { t } = useTranslation();
  const [modeMenuOpen, setModeMenuOpen] = useState(false);
  const [modeMenuPos, setModeMenuPos] = useState<{ left: number; top?: number; bottom?: number }>({
    left: 8,
    top: 8,
  });
  const modeMenuRef = useRef<HTMLDivElement | null>(null);
  const modeMenuPopRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!modeMenuOpen) return;
    const onDocClick = (e: MouseEvent) => {
      const target = e.target;
      if (
        target instanceof Node &&
        !modeMenuRef.current?.contains(target) &&
        !modeMenuPopRef.current?.contains(target)
      ) {
        setModeMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setModeMenuOpen(false);
    };
    const onResize = () => setModeMenuOpen(false);
    const onScroll = (e: Event) => {
      const target = e.target;
      if (target instanceof Node && modeMenuPopRef.current?.contains(target)) return;
      setModeMenuOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', onResize);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [modeMenuOpen]);

  const toggleModeMenu = () => {
    if (modeMenuOpen) {
      setModeMenuOpen(false);
      return;
    }
    const rect = modeMenuRef.current?.getBoundingClientRect();
    if (rect) {
      const zoom = getCurrentUiZoom();
      const vw = window.innerWidth / zoom;
      const vh = window.innerHeight / zoom;
      const right = rect.right / zoom;
      const top = rect.top / zoom;
      const bottom = rect.bottom / zoom;
      const menuW = Math.min(220, Math.max(170, vw - 16));
      const clampedLeft = Math.round(Math.max(8, Math.min(right - menuW, vw - menuW - 8)));
      const spaceBelow = vh - bottom;
      const openUp = spaceBelow < 180 && top > spaceBelow;
      setModeMenuPos(
        openUp
          ? { left: clampedLeft, bottom: Math.round(vh - top + 4) }
          : { left: clampedLeft, top: Math.round(bottom + 4) }
      );
    }
    setModeMenuOpen(true);
  };

  const modeLabel =
    workspaceMode === 'list'
      ? t('room.workspaceModes.listLabel')
      : workspaceMode === 'stage'
        ? t('room.workspaceModes.stageLabel')
        : t('room.workspaceModes.balancedLabel');

  return (
    <div className="ops-cmd-strip min-h-[var(--cmdbar-h)] bg-[var(--surface-sub)] border-b border-[var(--border-default)] px-2 py-[3px] flex items-center justify-end gap-1.5 flex-wrap shrink-0 overflow-visible">
      <div className="flex items-center justify-end gap-1 flex-wrap w-full min-w-0">
        {effectiveConf?.active && (
          <>
            <button
              type="button"
              className="ops-btn ops-btn--sm ops-btn--primary"
              onClick={onOpenInvite}
              title={t('room.inviteTitleShortcut')}
            >
              <UserPlus size={12} /> <span className="ops-cmd-label">{t('room.inviteShort')}</span>
            </button>
            <button
              type="button"
              className={`ops-btn ops-btn--sm${isLocked || effectiveConf.pin ? ' ops-btn--amber-tint' : ''}`}
              disabled={pendingCmd !== null}
              onClick={onOpenLockModal}
              title={
                isLocked
                  ? t('room.lockBtnTitleLocked')
                  : t('room.lockBtnTitleOpen')
              }
            >
              {pendingCmd === 'lock' ? (
                <Loader2 size={12} className="ops-spin" />
              ) : isLocked ? (
                <Lock size={12} color="var(--icon-amber)" />
              ) : (
                <Unlock size={12} color="var(--icon-emerald)" />
              )}
              <span className="ops-cmd-label">{isLocked ? t('room.lockedBtn') : t('room.lockPinBtn')}</span>
              {effectiveConf.pin && (
                <span
                  className="ops-mono ops-cmd-label"
                  style={{ fontSize: 10, padding: '0 4px', borderLeft: '1px solid var(--badge-amber-border)', opacity: 0.92 }}
                >
                  {effectiveConf.pin}
                </span>
              )}
            </button>
            <button
              type="button"
              className={`ops-btn ops-btn--sm${allGuestsMuted ? ' ops-btn--amber-tint' : ''}`}
              disabled={pendingCmd !== null || onlineGuestCount === 0}
              onClick={onToggleMuteGuests}
              title={
                onlineGuestCount === 0
                  ? t('room.noGuestsOnlineTitle')
                  : allGuestsMuted
                    ? t('room.unmuteGuestsTitle')
                    : t('room.muteGuestsTitle')
              }
            >
              {pendingCmd === 'muteGuests' ? (
                <Loader2 size={12} className="ops-spin" />
              ) : allGuestsMuted ? (
                <Mic size={12} color="var(--icon-amber)" />
              ) : (
                <MicOff size={12} color="var(--icon-red)" />
              )}
              <span className="ops-cmd-label">{allGuestsMuted ? t('room.unmuteGuestsShort') : t('room.muteGuestsShort')}</span>
            </button>
            <button
              type="button"
              className={`ops-btn ops-btn--sm${effectiveConf.recording ? ' ops-btn--red-tint' : ''}`}
              disabled={pendingCmd !== null}
              onClick={onToggleRecording}
              title={effectiveConf.recording ? t('room.stopRecordingTitle') : t('room.startRecordingTitle')}
            >
              {pendingCmd === 'recording' ? (
                <Loader2 size={12} className="ops-spin" />
              ) : effectiveConf.recording ? (
                <Square size={10} fill="var(--icon-red)" color="var(--icon-red)" />
              ) : (
                <Circle size={10} fill="var(--status-danger)" color="var(--status-danger)" />
              )}
              <span className="ops-cmd-label">
                {effectiveConf.recording ? t('room.recordingActiveShort') : t('room.recordShort')}
              </span>
            </button>
          </>
        )}

        {!effectiveConf?.active ? (
          <button
            type="button"
            className="ops-btn ops-btn--sm ops-btn--success"
            disabled={!effectiveConf || pendingCmd !== null}
            onClick={onStartRoom}
          >
            {pendingCmd === 'power' ? <Loader2 size={12} className="ops-spin" /> : <Play size={12} />}{' '}
            <span className="ops-cmd-label">{t('room.startRoomShort')}</span>
          </button>
        ) : (
          <button
            type="button"
            className="ops-btn ops-btn--sm ops-btn--red-soft"
            disabled={pendingCmd !== null}
            onClick={onRequestEndRoom}
          >
            {pendingCmd === 'power' ? <Loader2 size={12} className="ops-spin" /> : <PhoneOff size={12} />}{' '}
            <span className="ops-cmd-label">{t('room.stopRoomShort')}</span>
          </button>
        )}

        <div className="ops-cmd-layout-wrap">
          <SmartLayoutPicker
            currentCode={detail?.layout?.mosaic ?? effectiveConf?.layout ?? null}
            disabled={!effectiveConf?.active || pendingCmd !== null}
            onSelect={onSelectMosaic}
            fullWidth
            size="sm"
            collapseLabel
          />
        </div>

        {effectiveConf?.active && (detail?.layout?.cells || []).some(Boolean) && (
          <button
            type="button"
            className="ops-btn ops-btn--sm"
            disabled={pendingCmd !== null}
            onClick={onClearAllSlots}
            title={t('room.clearAllPinsTitle')}
          >
            {pendingCmd === 'clearAll' ? <Loader2 size={12} className="ops-spin" color="var(--icon-sky)" /> : <PinOff size={12} color="var(--icon-indigo)" />}
            <span className="ops-cmd-label">{t('room.clearAllPinsBtn')}</span>
          </button>
        )}

        <div ref={modeMenuRef} style={{ position: 'relative' }}>
          <button
            type="button"
            className="ops-btn ops-btn--sm"
            style={{ width: 28, padding: 0, justifyContent: 'center' }}
            aria-haspopup="menu"
            aria-expanded={modeMenuOpen}
            aria-label={t('room.workspaceModes.ariaPrefix', { mode: modeLabel })}
            onClick={toggleModeMenu}
            title={t('room.workspaceModes.ariaPrefix', { mode: modeLabel })}
          >
            {workspaceMode === 'list' ? (
              <List size={13} color="var(--icon-sky)" />
            ) : workspaceMode === 'stage' ? (
              <LayoutTemplate size={13} color="var(--icon-indigo)" />
            ) : (
              <Rows2 size={13} color="var(--icon-teal)" />
            )}
          </button>

          {modeMenuOpen &&
            createPortal(
              <div
                ref={modeMenuPopRef}
                role="menu"
                className="ops-panel"
                style={{
                  position: 'fixed',
                  ...modeMenuPos,
                  minWidth: 205,
                  maxWidth: 'calc(100vw / var(--ui-zoom, 1) - 16px)',
                  padding: 4,
                  zIndex: Z_INDEX.floating,
                  boxShadow: 'var(--shadow-popover)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 2,
                }}
              >
                {MODE_OPTIONS.map(({ id, labelKey, descKey, icon: Icon }) => {
                  const active = workspaceMode === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      role="menuitemradio"
                      aria-checked={active}
                      className={`ops-btn ops-btn--sm${active ? ' ops-btn--sky-soft' : ' ops-btn--ghost'}`}
                      style={{
                        border: 'none',
                        justifyContent: 'space-between',
                        height: 'auto',
                        padding: '5px 8px',
                        textAlign: 'left',
                      }}
                      onClick={() => {
                        onChangeWorkspaceMode(id);
                        setModeMenuOpen(false);
                      }}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
                        <Icon
                          size={13}
                          color={id === 'list' ? 'var(--icon-sky)' : id === 'stage' ? 'var(--icon-indigo)' : 'var(--icon-teal)'}
                          style={{ flexShrink: 0 }}
                        />
                        <span style={{ display: 'flex', flexDirection: 'column', lineHeight: 1.25 }}>
                          <span style={{ fontSize: 12, fontWeight: 600 }}>{t(labelKey)}</span>
                          <span style={{ fontSize: 10.5, fontWeight: 400, color: 'var(--text-muted)' }}>{t(descKey)}</span>
                        </span>
                      </span>
                      {active && <Check size={12} color="var(--icon-emerald)" style={{ flexShrink: 0 }} />}
                    </button>
                  );
                })}
              </div>,
              document.body
            )}
        </div>
      </div>
    </div>
  );
};

export const RoomCommandStrip = memo(RoomCommandStripComponent);
