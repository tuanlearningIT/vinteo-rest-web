import { memo, type FC, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import {
  LayoutGrid,
  Mic,
  MicOff,
  Monitor,
  MonitorOff,
  PhoneOff,
  RefreshCw,
  SlidersHorizontal,
  Star,
  Trash2,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { RmxModal } from '@/components/RmxModal';
import { Z_INDEX } from '@/styles/zIndex';
import type { DragPayload, ParticipantInfo } from '@/types/vinteo';
import { fmtKbps } from './participantGroupStyles';

export interface ActivePinMenuState {
  confId: string;
  pid: string;
  label: string;
  left: number;
  top: number;
}

export interface ParticipantOverlaysProps {
  currentConfId: string;
  confActive: boolean;
  totalSlots: number;
  touchSheetPart: ParticipantInfo | null;
  onCloseTouchSheet: () => void;
  onTouchPick?: (payload: DragPayload | null) => void;
  onAction?: (action: string, ids: string[], on?: boolean) => void | Promise<void>;
  onOpenAdvanced?: (p: ParticipantInfo) => void;
  activePinMenu: ActivePinMenuState | null;
  pinMenuRef: RefObject<HTMLDivElement | null>;
  onQuickPlace?: (idx: number, pid: string, label?: string) => void;
  onClosePinMenu: () => void;
  confirmDisconnect: boolean;
  selectedOnlineIds: string[];
  onCancelDisconnect: () => void;
  onConfirmDisconnect: () => void;
  propsPart: ParticipantInfo | null;
  onClosePropsPart: () => void;
}

const ParticipantOverlaysComponent: FC<ParticipantOverlaysProps> = ({
  currentConfId,
  confActive,
  totalSlots,
  touchSheetPart,
  onCloseTouchSheet,
  onTouchPick,
  onAction,
  onOpenAdvanced,
  activePinMenu,
  pinMenuRef,
  onQuickPlace,
  onClosePinMenu,
  confirmDisconnect,
  selectedOnlineIds,
  onCancelDisconnect,
  onConfirmDisconnect,
  propsPart,
  onClosePropsPart,
}) => {
  return (
    <>
      {touchSheetPart && (
        <RmxModal
          title={touchSheetPart.name || touchSheetPart.id}
          ariaLabel={`Thao tác nhanh: ${touchSheetPart.name || touchSheetPart.id}`}
          width={380}
          closeOnBackdrop
          onClose={onCloseTouchSheet}
          bodyStyle={{ padding: 12, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}
        >
          <button
            type="button"
            className="ops-btn ops-btn--primary"
            style={{ gridColumn: '1 / -1', minHeight: 42, justifyContent: 'center' }}
            onClick={() => {
              onTouchPick?.({
                kind: 'participant',
                id: touchSheetPart.id,
                conf: currentConfId,
                label: touchSheetPart.name || touchSheetPart.id,
              });
              onCloseTouchSheet();
            }}
          >
            <LayoutGrid size={14} /> Chọn để đặt vào ô bố cục
          </button>

          {!touchSheetPart.online ? (
            <button
              type="button"
              className="ops-btn ops-btn--success"
              style={{ gridColumn: '1 / -1', minHeight: 42, justifyContent: 'center' }}
              disabled={!confActive}
              onClick={() => {
                onAction?.('call', [touchSheetPart.id], true);
                onCloseTouchSheet();
              }}
            >
              <RefreshCw size={14} /> Gọi lại điểm cầu
            </button>
          ) : (
            <>
              <button
                type="button"
                className={`ops-btn ${touchSheetPart.isLecturer ? 'ops-btn--amber' : ''}`}
                style={{ gridColumn: '1 / -1', minHeight: 40, justifyContent: 'center' }}
                onClick={() => {
                  onAction?.('lecturer', [touchSheetPart.id], !touchSheetPart.isLecturer);
                  onCloseTouchSheet();
                }}
              >
                <Star size={14} /> {touchSheetPart.isLecturer ? 'Bỏ Giảng viên' : 'Chỉ định Giảng viên'}
              </button>
              <button
                type="button"
                className={`ops-btn ${!touchSheetPart.media?.mic ? 'ops-btn--red-soft' : ''}`}
                style={{ minHeight: 40, justifyContent: 'center' }}
                onClick={() => {
                  onAction?.('mic', [touchSheetPart.id], !touchSheetPart.media?.mic);
                  onCloseTouchSheet();
                }}
              >
                {touchSheetPart.media?.mic ? <MicOff size={14} /> : <Mic size={14} />}
                {touchSheetPart.media?.mic ? 'Tắt Mic' : 'Bật Mic'}
              </button>
              <button
                type="button"
                className={`ops-btn ${!touchSheetPart.media?.camera ? 'ops-btn--red-soft' : ''}`}
                style={{ minHeight: 40, justifyContent: 'center' }}
                onClick={() => {
                  onAction?.('camera', [touchSheetPart.id], !touchSheetPart.media?.camera);
                  onCloseTouchSheet();
                }}
              >
                {touchSheetPart.media?.camera ? <VideoOff size={14} /> : <Video size={14} />}
                {touchSheetPart.media?.camera ? 'Tắt Cam' : 'Bật Cam'}
              </button>
              <button
                type="button"
                className={`ops-btn ${!touchSheetPart.media?.audioOut ? 'ops-btn--red-soft' : ''}`}
                style={{ minHeight: 40, justifyContent: 'center' }}
                onClick={() => {
                  onAction?.('audioOut', [touchSheetPart.id], !touchSheetPart.media?.audioOut);
                  onCloseTouchSheet();
                }}
              >
                {touchSheetPart.media?.audioOut ? <VolumeX size={14} /> : <Volume2 size={14} />}
                {touchSheetPart.media?.audioOut ? 'Tắt Loa' : 'Bật Loa'}
              </button>
              <button
                type="button"
                className={`ops-btn ${!touchSheetPart.media?.videoOut ? 'ops-btn--red-soft' : ''}`}
                style={{ minHeight: 40, justifyContent: 'center' }}
                onClick={() => {
                  onAction?.('videoOut', [touchSheetPart.id], !touchSheetPart.media?.videoOut);
                  onCloseTouchSheet();
                }}
              >
                {touchSheetPart.media?.videoOut ? <MonitorOff size={14} /> : <Monitor size={14} />}
                {touchSheetPart.media?.videoOut ? 'Tắt Hình' : 'Bật Hình'}
              </button>
              {onOpenAdvanced && (
                <button
                  type="button"
                  className="ops-btn ops-btn--sky-soft"
                  style={{ gridColumn: '1 / -1', minHeight: 40, justifyContent: 'center' }}
                  onClick={() => {
                    onOpenAdvanced(touchSheetPart);
                    onCloseTouchSheet();
                  }}
                >
                  <SlidersHorizontal size={14} /> Điều khiển nâng cao
                </button>
              )}
              <button
                type="button"
                className="ops-btn ops-btn--danger"
                style={{ minHeight: 40, justifyContent: 'center' }}
                onClick={() => {
                  onAction?.('disconnect', [touchSheetPart.id], false);
                  onCloseTouchSheet();
                }}
              >
                <PhoneOff size={14} /> Ngắt kết nối
              </button>
            </>
          )}

          <button
            type="button"
            className="ops-btn ops-btn--red-soft"
            style={{ minHeight: 40, justifyContent: 'center', ...(touchSheetPart.online ? {} : { gridColumn: '1 / -1' }) }}
            onClick={() => {
              onAction?.('remove', [touchSheetPart.id], false);
              onCloseTouchSheet();
            }}
          >
            <Trash2 size={14} /> Xóa khỏi phòng
          </button>
        </RmxModal>
      )}

      {activePinMenu &&
        totalSlots > 0 &&
        createPortal(
          <div
            ref={pinMenuRef}
            className="ops-panel"
            style={{
              position: 'fixed',
              left: Math.min(activePinMenu.left, window.innerWidth - 210),
              top: Math.min(activePinMenu.top, window.innerHeight - 230),
              width: 200,
              maxHeight: 220,
              overflowY: 'auto',
              padding: 8,
              zIndex: Z_INDEX.popover,
              boxShadow: 'var(--shadow-popover)',
            }}
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--text-secondary)', marginBottom: 6, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              Ghim {activePinMenu.label} vào ô:
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 4 }}>
              {Array.from({ length: totalSlots }, (_, idx) => (
                <button
                  key={idx}
                  type="button"
                  className={`ops-btn ops-btn--xs${idx === 0 ? ' ops-btn--sky-soft' : ''}`}
                  style={{ justifyContent: 'center', fontWeight: 700 }}
                  onClick={() => {
                    onQuickPlace?.(idx, activePinMenu.pid, activePinMenu.label);
                    onClosePinMenu();
                  }}
                >
                  #{idx + 1}
                </button>
              ))}
            </div>
          </div>,
          document.body
        )}

      {confirmDisconnect && (
        <ConfirmDialog
          title="Ngắt kết nối hàng loạt"
          message={`Bạn có chắc muốn ngắt kết nối ${selectedOnlineIds.length} điểm cầu đang kết nối khỏi phòng họp?`}
          confirmLabel="Ngắt kết nối"
          danger
          onCancel={onCancelDisconnect}
          onConfirm={onConfirmDisconnect}
        />
      )}

      {propsPart && (
        <RmxModal
          title={`Thông số kênh truyền · ${propsPart.name || propsPart.id}`}
          ariaLabel="Thông số kênh truyền"
          width={440}
          onClose={onClosePropsPart}
          bodyStyle={{ padding: 14, display: 'grid', gridTemplateColumns: '140px 1fr', gap: '6px 10px', fontSize: 12 }}
          footer={
            <button type="button" className="ops-btn ops-btn--sm" onClick={onClosePropsPart}>
              Đóng
            </button>
          }
        >
          <span style={{ color: 'var(--text-muted)' }}>ID / Số:</span>
          <span className="ops-mono">{propsPart.id}</span>
          <span style={{ color: 'var(--text-muted)' }}>Giao thức:</span>
          <span className="ops-mono">{propsPart.protocol || 'SIP'}</span>
          <span style={{ color: 'var(--text-muted)' }}>Video Codec:</span>
          <span className="ops-mono">{propsPart.stats?.videoCodec || 'H264High'}</span>
          <span style={{ color: 'var(--text-muted)' }}>Audio Codec:</span>
          <span className="ops-mono">{propsPart.stats?.audioCodec || 'Opus'}</span>
          <span style={{ color: 'var(--text-muted)' }}>Độ phân giải RX / TX:</span>
          <span className="ops-mono">{propsPart.stats?.rxResolution || '—'} / {propsPart.stats?.txResolution || '—'}</span>
          <span style={{ color: 'var(--text-muted)' }}>Bitrate RX / TX:</span>
          <span className="ops-mono">{fmtKbps(propsPart.stats?.rxBitrate)} / {fmtKbps(propsPart.stats?.txBitrate)}</span>
          <span style={{ color: 'var(--text-muted)' }}>Mất gói (Loss):</span>
          <span className="ops-mono">{propsPart.stats?.rxLossPct ?? 0}% / {propsPart.stats?.txLossPct ?? 0}%</span>
          <span style={{ color: 'var(--text-muted)' }}>Jitter / Kênh (CH):</span>
          <span className="ops-mono">{propsPart.stats?.jitterMs ?? 0} ms / {propsPart.stats?.channel || 'CH1'}</span>
        </RmxModal>
      )}
    </>
  );
};

export const ParticipantOverlays = memo(ParticipantOverlaysComponent);
