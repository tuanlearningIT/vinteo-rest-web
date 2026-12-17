import { memo, useEffect, useRef, useState, type FC, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowRightLeft,
  ChevronDown,
  Mic,
  MicOff,
  Monitor,
  MonitorOff,
  Phone,
  PhoneOff,
  RefreshCw,
  Search,
  Users,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { ConferenceSummary } from '@/types/vinteo';
import type { ParticipantFilterMode, ParticipantStats } from '@/utils/participantList';
import { participantGroupStyles as styles } from './participantGroupStyles';

export interface ParticipantToolbarProps {
  visibleCount: number;
  totalPartsCount: number;
  stats: ParticipantStats;
  selCount: number;
  selectedOnlineCount: number;
  selectedOfflineCount: number;
  disconnectedCount: number;
  confActive: boolean;
  batchBusy: boolean;
  search: string;
  onSearchChange: (val: string) => void;
  effectiveFilter: ParticipantFilterMode;
  onSelectFilter: (mode: ParticipantFilterMode) => void;
  onQuickSelect: (mode: string) => void;
  onClearSelection: () => void;
  onBatchAction: (action: string, on: boolean) => void;
  onRedialAllDisconnected: () => void;
  otherConfs: ConferenceSummary[];
  activeTargetConf: string;
  onChangeTargetConf: (confId: string) => void;
  onMoveSelected: () => void;
  searchInputRef?: RefObject<HTMLInputElement | null>;
}

const ParticipantToolbarComponent: FC<ParticipantToolbarProps> = ({
  visibleCount,
  totalPartsCount,
  stats,
  selCount,
  selectedOnlineCount,
  selectedOfflineCount,
  disconnectedCount,
  confActive,
  batchBusy,
  search,
  onSearchChange,
  effectiveFilter,
  onSelectFilter,
  onQuickSelect,
  onClearSelection,
  onBatchAction,
  onRedialAllDisconnected,
  otherConfs,
  activeTargetConf,
  onChangeTargetConf,
  onMoveSelected,
  searchInputRef,
}) => {
  const [selectMenuOpen, setSelectMenuOpen] = useState(false);
  const [selectMenuPos, setSelectMenuPos] = useState<{ left: number; top?: number; bottom?: number }>({
    left: 0,
    top: 0,
  });
  const selectRef = useRef<HTMLDivElement | null>(null);
  const selectMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!selectMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target;
      if (t instanceof Node && !selectRef.current?.contains(t) && !selectMenuRef.current?.contains(t)) {
        setSelectMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectMenuOpen(false);
    };
    const onClose = () => setSelectMenuOpen(false);
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', onClose);
    window.addEventListener('scroll', onClose, true);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onClose);
      window.removeEventListener('scroll', onClose, true);
    };
  }, [selectMenuOpen]);

  const toggleSelectMenu = () => {
    if (selectMenuOpen) {
      setSelectMenuOpen(false);
      return;
    }
    const rect = selectRef.current?.getBoundingClientRect();
    if (rect) {
      const spaceBelow = window.innerHeight - rect.bottom;
      const openUp = spaceBelow < 240 && rect.top > spaceBelow;
      setSelectMenuPos(
        openUp
          ? { left: Math.max(8, rect.left), bottom: window.innerHeight - rect.top + 4 }
          : { left: Math.max(8, rect.left), top: rect.bottom + 4 }
      );
    }
    setSelectMenuOpen(true);
  };

  const handleQuickSelectClick = (mode: string) => {
    setSelectMenuOpen(false);
    onQuickSelect(mode);
  };

  const hasSel = selCount > 0;
  const hasSelOnline = selectedOnlineCount > 0;
  const hasSelOffline = selectedOfflineCount > 0;

  return (
    <>
      <div style={styles.toolbar}>
        <div ref={selectRef} style={{ position: 'relative' }}>
          <button
            type="button"
            className={`ops-btn ops-btn--xs${selectMenuOpen ? ' ops-btn--sky-soft' : ''}`}
            style={{ height: 26, padding: '0 6px' }}
            onClick={toggleSelectMenu}
            title="Chọn nhanh nhóm điểm cầu"
          >
            <Users size={13} />
            <ChevronDown size={11} />
          </button>
          {selectMenuOpen &&
            createPortal(
              <div ref={selectMenuRef} className="ops-popover" style={{ ...styles.selectDrop, ...selectMenuPos }}>
                <button
                  type="button"
                  className="ops-menu-item"
                  style={styles.dropItem}
                  disabled={visibleCount === 0}
                  onClick={() => handleQuickSelectClick('all')}
                >
                  <span>Chọn tất cả đang lọc</span>
                  <span className="ops-mono ops-tabular" style={styles.dropCount}>
                    {visibleCount}
                  </span>
                </button>
                <button
                  type="button"
                  className="ops-menu-item"
                  style={styles.dropItem}
                  disabled={stats.connected === 0}
                  onClick={() => handleQuickSelectClick('connected')}
                >
                  <span>Đang kết nối</span>
                  <span className="ops-mono ops-tabular" style={styles.dropCount}>
                    {stats.connected}
                  </span>
                </button>
                <button
                  type="button"
                  className="ops-menu-item"
                  style={styles.dropItem}
                  disabled={stats.disconnected === 0}
                  onClick={() => handleQuickSelectClick('disconnected')}
                >
                  <span>Chưa kết nối</span>
                  <span className="ops-mono ops-tabular" style={styles.dropCount}>
                    {stats.disconnected}
                  </span>
                </button>
                <button
                  type="button"
                  className="ops-menu-item"
                  style={styles.dropItem}
                  disabled={stats.unmuted === 0}
                  onClick={() => handleQuickSelectClick('unmuted')}
                >
                  <span>Đang mở mic</span>
                  <span className="ops-mono ops-tabular" style={styles.dropCount}>
                    {stats.unmuted}
                  </span>
                </button>
                <button
                  type="button"
                  className="ops-menu-item"
                  style={styles.dropItem}
                  disabled={stats.muted === 0}
                  onClick={() => handleQuickSelectClick('muted')}
                >
                  <span>Đang tắt mic</span>
                  <span className="ops-mono ops-tabular" style={styles.dropCount}>
                    {stats.muted}
                  </span>
                </button>
                <div style={{ height: 1, backgroundColor: 'var(--border-subtle)', margin: '4px 0' }} />
                <button
                  type="button"
                  className="ops-menu-item"
                  style={styles.dropItem}
                  disabled={totalPartsCount === 0}
                  onClick={() => handleQuickSelectClick('invert')}
                >
                  <span>Đảo ngược lựa chọn</span>
                </button>
                <button
                  type="button"
                  className="ops-menu-item"
                  style={{ ...styles.dropItem, color: 'var(--badge-red-text)' }}
                  disabled={selCount === 0}
                  onClick={() => handleQuickSelectClick('clear')}
                >
                  <span>Bỏ chọn tất cả</span>
                </button>
              </div>,
              document.body
            )}
        </div>

        <span className="ops-divider-v" />

        <div style={styles.iconGroup}>
          <button
            type="button"
            className="ops-icon-btn"
            style={styles.actBtn}
            disabled={batchBusy || !hasSelOnline}
            title={hasSelOnline ? `Tắt mic (${selectedOnlineCount} đang kết nối)` : 'Chọn điểm cầu đang kết nối để tắt mic'}
            onClick={() => onBatchAction('mic', false)}
          >
            <MicOff size={13} />
          </button>
          <button
            type="button"
            className="ops-icon-btn"
            style={styles.actBtn}
            disabled={batchBusy || !hasSelOnline}
            title={hasSelOnline ? `Bật mic (${selectedOnlineCount} đang kết nối)` : 'Chọn điểm cầu đang kết nối để bật mic'}
            onClick={() => onBatchAction('mic', true)}
          >
            <Mic size={13} />
          </button>
          <button
            type="button"
            className="ops-icon-btn"
            style={styles.actBtn}
            disabled={batchBusy || !hasSelOnline}
            title={hasSelOnline ? `Tắt camera (${selectedOnlineCount} đang kết nối)` : 'Chọn điểm cầu đang kết nối để tắt camera'}
            onClick={() => onBatchAction('camera', false)}
          >
            <VideoOff size={13} />
          </button>
          <button
            type="button"
            className="ops-icon-btn"
            style={styles.actBtn}
            disabled={batchBusy || !hasSelOnline}
            title={hasSelOnline ? `Bật camera (${selectedOnlineCount} đang kết nối)` : 'Chọn điểm cầu đang kết nối để bật camera'}
            onClick={() => onBatchAction('camera', true)}
          >
            <Video size={13} />
          </button>
        </div>

        <span className="ops-divider-v" />

        <div style={styles.iconGroup}>
          <button
            type="button"
            className="ops-icon-btn"
            style={styles.actBtn}
            disabled={batchBusy || !hasSelOnline}
            title={hasSelOnline ? `Tắt loa (${selectedOnlineCount} đang kết nối)` : 'Chọn điểm cầu đang kết nối để tắt loa'}
            onClick={() => onBatchAction('audioOut', false)}
          >
            <VolumeX size={13} />
          </button>
          <button
            type="button"
            className="ops-icon-btn"
            style={styles.actBtn}
            disabled={batchBusy || !hasSelOnline}
            title={hasSelOnline ? `Bật loa (${selectedOnlineCount} đang kết nối)` : 'Chọn điểm cầu đang kết nối để bật loa'}
            onClick={() => onBatchAction('audioOut', true)}
          >
            <Volume2 size={13} />
          </button>
          <button
            type="button"
            className="ops-icon-btn"
            style={styles.actBtn}
            disabled={batchBusy || !hasSelOnline}
            title={hasSelOnline ? `Tắt nhận hình (${selectedOnlineCount} đang kết nối)` : 'Chọn điểm cầu đang kết nối để tắt nhận hình'}
            onClick={() => onBatchAction('videoOut', false)}
          >
            <MonitorOff size={13} />
          </button>
          <button
            type="button"
            className="ops-icon-btn"
            style={styles.actBtn}
            disabled={batchBusy || !hasSelOnline}
            title={hasSelOnline ? `Bật nhận hình (${selectedOnlineCount} đang kết nối)` : 'Chọn điểm cầu đang kết nối để bật nhận hình'}
            onClick={() => onBatchAction('videoOut', true)}
          >
            <Monitor size={13} />
          </button>
        </div>

        <span className="ops-divider-v" />

        <div style={styles.iconGroup}>
          <button
            type="button"
            className="ops-btn ops-btn--xs ops-btn--emerald-soft"
            style={styles.actBtn}
            disabled={batchBusy || !hasSelOffline || !confActive}
            title={hasSelOffline ? `Gọi (${selectedOfflineCount} chưa kết nối)` : 'Chọn điểm cầu chưa kết nối để gọi'}
            onClick={() => onBatchAction('call', true)}
          >
            <Phone size={12} />
          </button>
          <button
            type="button"
            className="ops-btn ops-btn--xs ops-btn--red-soft"
            style={styles.actBtn}
            disabled={batchBusy || !hasSelOnline}
            title={hasSelOnline ? `Ngắt kết nối (${selectedOnlineCount} đang kết nối)` : 'Chọn điểm cầu đang kết nối để ngắt'}
            onClick={() => onBatchAction('disconnect', false)}
          >
            <PhoneOff size={12} />
          </button>
        </div>

        {hasSel && (
          <button
            type="button"
            className="ops-btn ops-btn--xs ops-btn--sky-soft"
            style={{ height: 24, gap: 4 }}
            onClick={onClearSelection}
            title="Bỏ chọn tất cả"
          >
            <span>Chọn {selCount}</span>
            <X size={11} />
          </button>
        )}

        <button
          type="button"
          className="ops-btn ops-btn--xs ops-btn--emerald-soft"
          style={styles.actBtn}
          disabled={batchBusy || disconnectedCount === 0 || !confActive}
          title={`Gọi lại tất cả điểm cầu đã ngắt (${disconnectedCount})`}
          onClick={onRedialAllDisconnected}
        >
          <RefreshCw size={12} className={batchBusy ? 'ops-spin' : ''} />
        </button>

        <div className="ops-search-box" style={{ flex: '1 1 160px', maxWidth: 260, height: 26 }}>
          <Search size={12} color="var(--text-dim)" />
          <input
            ref={searchInputRef}
            className="ops-bare-input"
            style={{ fontSize: 11.5 }}
            placeholder="Tìm tên, số, giao thức... (Ctrl+F)"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
          />
          {search && (
            <button type="button" className="ops-search-clear" onClick={() => onSearchChange('')}>
              <X size={11} />
            </button>
          )}
        </div>

        <div className="ops-segmented" style={{ marginLeft: 'auto', flexWrap: 'wrap' }}>
          <button
            type="button"
            className={`ops-segmented__btn${effectiveFilter === 'all' ? ' ops-segmented__btn--active' : ''}`}
            onClick={() => onSelectFilter('all')}
          >
            Tất cả {stats.all}
          </button>
          <button
            type="button"
            className={`ops-segmented__btn${effectiveFilter === 'connected' ? ' ops-segmented__btn--active' : ''}`}
            onClick={() => onSelectFilter('connected')}
          >
            Kết nối {stats.connected}
          </button>
          {stats.onstage > 0 && (
            <button
              type="button"
              className={`ops-segmented__btn${effectiveFilter === 'onstage' ? ' ops-segmented__btn--active' : ''}`}
              onClick={() => onSelectFilter('onstage')}
            >
              Sân khấu {stats.onstage}
            </button>
          )}
          {stats.speaking > 0 && (
            <button
              type="button"
              className={`ops-segmented__btn${effectiveFilter === 'speaking' ? ' ops-segmented__btn--active' : ''}`}
              onClick={() => onSelectFilter('speaking')}
            >
              Đang nói {stats.speaking}
            </button>
          )}
          {stats.unmuted > 0 && (
            <button
              type="button"
              className={`ops-segmented__btn${effectiveFilter === 'unmuted' ? ' ops-segmented__btn--active' : ''}`}
              onClick={() => onSelectFilter('unmuted')}
            >
              Bật mic {stats.unmuted}
            </button>
          )}
          {stats.weak > 0 && (
            <button
              type="button"
              className={`ops-segmented__btn${effectiveFilter === 'weak' ? ' ops-segmented__btn--active' : ''}`}
              style={{ color: 'var(--badge-amber-text)' }}
              onClick={() => onSelectFilter('weak')}
            >
              Mạng yếu {stats.weak}
            </button>
          )}
          <button
            type="button"
            className={`ops-segmented__btn${effectiveFilter === 'muted' ? ' ops-segmented__btn--active' : ''}`}
            onClick={() => onSelectFilter('muted')}
          >
            Tắt mic {stats.muted}
          </button>
          <button
            type="button"
            className={`ops-segmented__btn${effectiveFilter === 'disconnected' ? ' ops-segmented__btn--active' : ''}`}
            onClick={() => onSelectFilter('disconnected')}
          >
            Ngắt {stats.disconnected}
          </button>
          {hasSel && (
            <button
              type="button"
              className={`ops-segmented__btn${effectiveFilter === 'selected' ? ' ops-segmented__btn--active' : ''}`}
              onClick={() => onSelectFilter('selected')}
            >
              Đã chọn {selCount}
            </button>
          )}
        </div>
      </div>

      {hasSelOnline && otherConfs.length > 0 && (
        <div className="ops-subpanel" style={styles.transferBar}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11.5, fontWeight: 600, color: 'var(--text-secondary)' }}>
            <ArrowRightLeft size={13} color="var(--text-accent)" />
            Điều chuyển nhóm sang phòng khác:
          </span>
          <select
            className="ops-select ops-select--sm"
            style={{ minWidth: 210 }}
            value={activeTargetConf}
            onChange={(e) => onChangeTargetConf(e.target.value)}
          >
            <option value="">-- Chọn phòng hội nghị đích --</option>
            {otherConfs.map((o) => (
              <option key={o.id} value={o.id}>
                {o.number || o.id} · {o.name} {o.active ? '(Đang họp)' : '(Chưa bật)'}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="ops-btn ops-btn--sm ops-btn--primary"
            disabled={!activeTargetConf}
            onClick={onMoveSelected}
          >
            Chuyển ({selectedOnlineCount})
          </button>
        </div>
      )}
    </>
  );
};

export const ParticipantToolbar = memo(ParticipantToolbarComponent);
