import { memo, useEffect, useRef, useState, type FC, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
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
import { getCurrentUiZoom } from '@/constants/layout';
import type { ConferenceSummary } from '@/types/vinteo';
import type { ParticipantFilterMode, ParticipantListStats } from '@/utils/participantList';
import { participantGroupStyles as styles } from './participantGroupStyles';

export interface ParticipantToolbarProps {
  visibleCount: number;
  totalPartsCount: number;
  stats: ParticipantListStats;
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
  const { t } = useTranslation();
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
      const zoom = getCurrentUiZoom();
      const vw = window.innerWidth / zoom;
      const vh = window.innerHeight / zoom;
      const left = rect.left / zoom;
      const top = rect.top / zoom;
      const bottom = rect.bottom / zoom;
      const menuW = Math.min(220, Math.max(180, vw - 16));
      const clampedLeft = Math.round(Math.max(8, Math.min(left, vw - menuW - 8)));
      const spaceBelow = vh - bottom;
      const openUp = spaceBelow < 240 && top > spaceBelow;
      setSelectMenuPos(
        openUp
          ? { left: clampedLeft, bottom: Math.round(vh - top + 4) }
          : { left: clampedLeft, top: Math.round(bottom + 4) }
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
            title={t('participants.quickSelectTitle')}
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
                  <span>{t('participants.quickSelectFiltered')}</span>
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
                  <span>{t('participants.quickSelectConnected')}</span>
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
                  <span>{t('participants.quickSelectDisconnected')}</span>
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
                  <span>{t('participants.quickSelectUnmuted')}</span>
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
                  <span>{t('participants.quickSelectMuted')}</span>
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
                  <span>{t('participants.quickSelectInvert')}</span>
                </button>
                <button
                  type="button"
                  className="ops-menu-item"
                  style={{ ...styles.dropItem, color: 'var(--badge-red-text)' }}
                  disabled={selCount === 0}
                  onClick={() => handleQuickSelectClick('clear')}
                >
                  <span>{t('participants.quickSelectClear')}</span>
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
            title={hasSelOnline ? t('participants.bulkMuteTitle', { count: selectedOnlineCount }) : t('participants.bulkMuteEmpty')}
            onClick={() => onBatchAction('mic', false)}
          >
            <MicOff size={13} />
          </button>
          <button
            type="button"
            className="ops-icon-btn"
            style={styles.actBtn}
            disabled={batchBusy || !hasSelOnline}
            title={hasSelOnline ? t('participants.bulkUnmuteTitle', { count: selectedOnlineCount }) : t('participants.bulkUnmuteEmpty')}
            onClick={() => onBatchAction('mic', true)}
          >
            <Mic size={13} />
          </button>
          <button
            type="button"
            className="ops-icon-btn"
            style={styles.actBtn}
            disabled={batchBusy || !hasSelOnline}
            title={hasSelOnline ? t('participants.bulkCamOffTitle', { count: selectedOnlineCount }) : t('participants.bulkCamOffEmpty')}
            onClick={() => onBatchAction('camera', false)}
          >
            <VideoOff size={13} />
          </button>
          <button
            type="button"
            className="ops-icon-btn"
            style={styles.actBtn}
            disabled={batchBusy || !hasSelOnline}
            title={hasSelOnline ? t('participants.bulkCamOnTitle', { count: selectedOnlineCount }) : t('participants.bulkCamOnEmpty')}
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
            title={hasSelOnline ? t('participants.bulkAudioOffTitle', { count: selectedOnlineCount }) : t('participants.bulkAudioOffEmpty')}
            onClick={() => onBatchAction('audioOut', false)}
          >
            <VolumeX size={13} />
          </button>
          <button
            type="button"
            className="ops-icon-btn"
            style={styles.actBtn}
            disabled={batchBusy || !hasSelOnline}
            title={hasSelOnline ? t('participants.bulkAudioOnTitle', { count: selectedOnlineCount }) : t('participants.bulkAudioOnEmpty')}
            onClick={() => onBatchAction('audioOut', true)}
          >
            <Volume2 size={13} />
          </button>
          <button
            type="button"
            className="ops-icon-btn"
            style={styles.actBtn}
            disabled={batchBusy || !hasSelOnline}
            title={hasSelOnline ? t('participants.bulkVideoOffTitle', { count: selectedOnlineCount }) : t('participants.bulkVideoOffEmpty')}
            onClick={() => onBatchAction('videoOut', false)}
          >
            <MonitorOff size={13} />
          </button>
          <button
            type="button"
            className="ops-icon-btn"
            style={styles.actBtn}
            disabled={batchBusy || !hasSelOnline}
            title={hasSelOnline ? t('participants.bulkVideoOnTitle', { count: selectedOnlineCount }) : t('participants.bulkVideoOnEmpty')}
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
            title={hasSelOffline ? t('participants.bulkCallTitle', { count: selectedOfflineCount }) : t('participants.bulkCallEmpty')}
            onClick={() => onBatchAction('call', true)}
          >
            <Phone size={12} />
          </button>
          <button
            type="button"
            className="ops-btn ops-btn--xs ops-btn--red-soft"
            style={styles.actBtn}
            disabled={batchBusy || !hasSelOnline}
            title={hasSelOnline ? t('participants.bulkDisconnectTitle', { count: selectedOnlineCount }) : t('participants.bulkDisconnectEmpty')}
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
            title={t('participants.clearSelection')}
          >
            <span>{t('participants.selectedBadge', { count: selCount })}</span>
            <X size={11} />
          </button>
        )}

        <button
          type="button"
          className="ops-btn ops-btn--xs ops-btn--emerald-soft"
          style={styles.actBtn}
          disabled={batchBusy || disconnectedCount === 0 || !confActive}
          title={t('participants.redialAllTitle', { count: disconnectedCount })}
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
            placeholder={t('participants.searchPlaceholder')}
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
          />
          {search && (
            <button type="button" className="ops-search-clear" onClick={() => onSearchChange('')}>
              <X size={11} />
            </button>
          )}
        </div>

        <div className="ops-segmented ops-part-filters">
          <button
            type="button"
            className={`ops-segmented__btn${effectiveFilter === 'all' ? ' ops-segmented__btn--active' : ''}`}
            onClick={() => onSelectFilter('all')}
          >
            {t('participants.filterAll', { count: stats.all })}
          </button>
          <button
            type="button"
            className={`ops-segmented__btn${effectiveFilter === 'connected' ? ' ops-segmented__btn--active' : ''}`}
            onClick={() => onSelectFilter('connected')}
          >
            {t('participants.filterConnected', { count: stats.connected })}
          </button>
          {stats.onstage > 0 && (
            <button
              type="button"
              className={`ops-segmented__btn${effectiveFilter === 'onstage' ? ' ops-segmented__btn--active' : ''}`}
              onClick={() => onSelectFilter('onstage')}
            >
              {t('participants.filterOnstage', { count: stats.onstage })}
            </button>
          )}
          {stats.speaking > 0 && (
            <button
              type="button"
              className={`ops-segmented__btn${effectiveFilter === 'speaking' ? ' ops-segmented__btn--active' : ''}`}
              onClick={() => onSelectFilter('speaking')}
            >
              {t('participants.filterSpeaking', { count: stats.speaking })}
            </button>
          )}
          {stats.unmuted > 0 && (
            <button
              type="button"
              className={`ops-segmented__btn${effectiveFilter === 'unmuted' ? ' ops-segmented__btn--active' : ''}`}
              onClick={() => onSelectFilter('unmuted')}
            >
              {t('participants.filterUnmuted', { count: stats.unmuted })}
            </button>
          )}
          {stats.weak > 0 && (
            <button
              type="button"
              className={`ops-segmented__btn${effectiveFilter === 'weak' ? ' ops-segmented__btn--active' : ''}`}
              style={{ color: 'var(--badge-amber-text)' }}
              onClick={() => onSelectFilter('weak')}
            >
              {t('participants.filterWeak', { count: stats.weak })}
            </button>
          )}
          <button
            type="button"
            className={`ops-segmented__btn${effectiveFilter === 'muted' ? ' ops-segmented__btn--active' : ''}`}
            onClick={() => onSelectFilter('muted')}
          >
            {t('participants.filterMuted', { count: stats.muted })}
          </button>
          <button
            type="button"
            className={`ops-segmented__btn${effectiveFilter === 'disconnected' ? ' ops-segmented__btn--active' : ''}`}
            onClick={() => onSelectFilter('disconnected')}
          >
            {t('participants.filterDisconnected', { count: stats.disconnected })}
          </button>
          {hasSel && (
            <button
              type="button"
              className={`ops-segmented__btn${effectiveFilter === 'selected' ? ' ops-segmented__btn--active' : ''}`}
              onClick={() => onSelectFilter('selected')}
            >
              {t('participants.filterSelected', { count: selCount })}
            </button>
          )}
        </div>
      </div>

      {hasSelOnline && otherConfs.length > 0 && (
        <div className="ops-subpanel" style={styles.transferBar}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11.5, fontWeight: 600, color: 'var(--text-secondary)' }}>
            <ArrowRightLeft size={13} color="var(--text-accent)" />
            {t('participants.moveLabel')}
          </span>
          <select
            className="ops-select ops-select--sm"
            style={{ minWidth: 210 }}
            value={activeTargetConf}
            onChange={(e) => onChangeTargetConf(e.target.value)}
          >
            <option value="">{t('participants.movePlaceholder')}</option>
            {otherConfs.map((o) => (
              <option key={o.id} value={o.id}>
                {o.number || o.id} · {o.name} {o.active ? t('participants.moveRoomActiveTag') : t('participants.moveRoomStandbyTag')}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="ops-btn ops-btn--sm ops-btn--primary"
            disabled={!activeTargetConf}
            onClick={onMoveSelected}
          >
            {t('participants.moveBtn', { count: selectedOnlineCount })}
          </button>
        </div>
      )}
    </>
  );
};

export const ParticipantToolbar = memo(ParticipantToolbarComponent);
