import { memo, useEffect, useRef, useState, type CSSProperties, type FC } from 'react';
import {
  Check,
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
  Unlock,
  UserPlus,
} from 'lucide-react';
import { SmartLayoutPicker } from '@/features/workspace';
import { Z_INDEX } from '@/styles/zIndex';
import type { ConferenceDetail, ConferenceSummary } from '@/types/vinteo';

export type PendingRoomCmd = 'lock' | 'muteGuests' | 'power' | 'mosaic' | 'clearAll' | null;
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
  onStartRoom: () => void;
  onRequestEndRoom: () => void;
  onSelectMosaic: (code: string) => void;
  onClearAllSlots: () => void;
}

const MODE_OPTIONS = [
  { id: 'list', label: 'Danh sách', desc: 'Thu gọn sân khấu thành 1 dòng', icon: List },
  { id: 'balanced', label: 'Cân bằng', desc: 'Sân khấu + Bảng điểm cầu', icon: Rows2 },
  { id: 'stage', label: 'Sân khấu', desc: 'Mở rộng toàn bộ sân khấu', icon: LayoutTemplate },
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
  onStartRoom,
  onRequestEndRoom,
  onSelectMosaic,
  onClearAllSlots,
}) => {
  const [modeMenuOpen, setModeMenuOpen] = useState(false);
  const modeMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!modeMenuOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (modeMenuRef.current && e.target instanceof Node && !modeMenuRef.current.contains(e.target)) {
        setModeMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setModeMenuOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      window.removeEventListener('keydown', onKey);
    };
  }, [modeMenuOpen]);

  const modeLabel =
    workspaceMode === 'list' ? 'Danh sách' : workspaceMode === 'stage' ? 'Sân khấu' : 'Cân bằng';

  return (
    <div className="ops-cmd-strip" style={styles.cmdStrip}>
      <div style={styles.actionsZone}>
        {effectiveConf?.active && (
          <>
            <button
              type="button"
              className="ops-btn ops-btn--sm ops-btn--primary"
              onClick={onOpenInvite}
              title="Mời điểm cầu (Ctrl+I)"
            >
              <UserPlus size={12} /> <span className="ops-cmd-label">Mời</span>
            </button>
            <button
              type="button"
              className={`ops-btn ops-btn--sm${isLocked || effectiveConf.pin ? ' ops-btn--amber' : ''}`}
              disabled={pendingCmd !== null}
              onClick={onOpenLockModal}
              title={
                isLocked
                  ? 'Phòng đang khóa — Bấm để mở khóa hoặc đổi mã PIN'
                  : 'Khóa phòng / Đặt mã PIN Vinteo'
              }
            >
              {pendingCmd === 'lock' ? (
                <Loader2 size={12} className="ops-spin" />
              ) : isLocked ? (
                <Lock size={12} />
              ) : (
                <Unlock size={12} />
              )}
              <span className="ops-cmd-label">{isLocked ? 'Đang khóa' : 'Khóa / PIN'}</span>
              {effectiveConf.pin && (
                <span
                  className="ops-mono ops-cmd-label"
                  style={{ fontSize: 10, padding: '0 4px', borderLeft: '1px solid currentColor', opacity: 0.9 }}
                >
                  {effectiveConf.pin}
                </span>
              )}
            </button>
            <button
              type="button"
              className={`ops-btn ops-btn--sm${allGuestsMuted ? ' ops-btn--amber' : ''}`}
              disabled={pendingCmd !== null || onlineGuestCount === 0}
              onClick={onToggleMuteGuests}
              title={
                onlineGuestCount === 0
                  ? 'Không có khách đang kết nối'
                  : allGuestsMuted
                    ? 'Mở mic toàn bộ khách (trừ Chủ tọa / Giảng viên)'
                    : 'Tắt mic toàn bộ khách (trừ Chủ tọa / Giảng viên)'
              }
            >
              {pendingCmd === 'muteGuests' ? (
                <Loader2 size={12} className="ops-spin" />
              ) : allGuestsMuted ? (
                <Mic size={12} />
              ) : (
                <MicOff size={12} />
              )}
              <span className="ops-cmd-label">{allGuestsMuted ? 'Mở khách' : 'Tắt khách'}</span>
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
            <span className="ops-cmd-label">Bật phòng</span>
          </button>
        ) : (
          <button
            type="button"
            className="ops-btn ops-btn--sm ops-btn--red-soft"
            disabled={pendingCmd !== null}
            onClick={onRequestEndRoom}
          >
            {pendingCmd === 'power' ? <Loader2 size={12} className="ops-spin" /> : <PhoneOff size={12} />}{' '}
            <span className="ops-cmd-label">Kết thúc</span>
          </button>
        )}

        <span className="ops-divider-v" />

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
            title="Bỏ ghim toàn bộ ô trên Sân khấu"
          >
            {pendingCmd === 'clearAll' ? <Loader2 size={12} className="ops-spin" /> : <PinOff size={12} />}
            <span className="ops-cmd-label">Bỏ ghim tất cả</span>
          </button>
        )}

        <span className="ops-divider-v" />

        <div ref={modeMenuRef} style={{ position: 'relative' }}>
          <button
            type="button"
            className="ops-btn ops-btn--sm"
            style={{ width: 28, padding: 0, justifyContent: 'center' }}
            aria-haspopup="menu"
            aria-expanded={modeMenuOpen}
            aria-label={`Chế độ hiển thị: ${modeLabel}`}
            onClick={() => setModeMenuOpen((v) => !v)}
            title={`Chế độ hiển thị: ${modeLabel}`}
          >
            {workspaceMode === 'list' ? (
              <List size={13} />
            ) : workspaceMode === 'stage' ? (
              <LayoutTemplate size={13} />
            ) : (
              <Rows2 size={13} />
            )}
          </button>

          {modeMenuOpen && (
            <div
              role="menu"
              className="ops-panel"
              style={{
                position: 'absolute',
                top: 'calc(100% + 4px)',
                right: 0,
                minWidth: 205,
                padding: 4,
                zIndex: Z_INDEX.popover,
                boxShadow: 'var(--shadow-popover)',
                display: 'flex',
                flexDirection: 'column',
                gap: 2,
              }}
            >
              {MODE_OPTIONS.map(({ id, label, desc, icon: Icon }) => {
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
                      <Icon size={13} style={{ flexShrink: 0 }} />
                      <span style={{ display: 'flex', flexDirection: 'column', lineHeight: 1.25 }}>
                        <span style={{ fontSize: 12, fontWeight: 600 }}>{label}</span>
                        <span style={{ fontSize: 10.5, fontWeight: 400, color: 'var(--text-muted)' }}>{desc}</span>
                      </span>
                    </span>
                    {active && <Check size={12} style={{ flexShrink: 0 }} />}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export const RoomCommandStrip = memo(RoomCommandStripComponent);

const styles: Record<string, CSSProperties> = {
  cmdStrip: {
    minHeight: 'var(--cmdbar-h)',
    backgroundColor: 'var(--surface-sub)',
    borderBottom: '1px solid var(--border-default)',
    padding: '3px 8px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 6,
    flexWrap: 'nowrap',
    flexShrink: 0,
    overflow: 'visible',
  },
  actionsZone: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 4,
    flexWrap: 'nowrap',
    minWidth: 0,
  },
};
