import { useCallback, useEffect, useRef, useState, type FC } from 'react';
import {
  Circle,
  Headphones,
  Loader2,
  MessageSquare,
  Plus,
  RefreshCw,
  Save,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  Video,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { getIntlLocale } from '@/i18n';
import { opsApi } from '@/services';
import {
  BANDWIDTH_KBPS_OPTIONS,
  type ConferenceAudioChannels,
  type ConferenceChatMessage,
  type ConferenceMediaConfig,
  type ConferenceModeratorConfig,
  type ConferenceSummary,
  type ParticipantInfo,
} from '@/types/vinteo';
import { RecordingConfigPanel } from './RecordingConfigPanel';

export interface BannerStyleOptions {
  size?: number;
  position?: number;
  speed?: number;
  repeat?: number;
  opacity?: number;
  color?: string;
  background?: string;
  clear?: boolean;
}

export interface BannerPanelProps {
  mcuId?: string;
  conf: ConferenceSummary;
  parts?: ParticipantInfo[];
  selectedIds: string[];
  pendingRecording?: boolean;
  onToggleRecording?: (on: boolean) => Promise<void> | void;
  onSendMessage: (text: string, ids?: string[], style?: BannerStyleOptions) => Promise<boolean | void>;
  onSaveMediaConfig?: (cfg: ConferenceMediaConfig) => Promise<void>;
  requestedSubTab?: { confId: string; subTab: 'banner' | 'media'; seq: number } | null;
  say?: (msg: string, level?: 'info' | 'warn' | 'error') => void;
}

const FONT_SIZES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;
const POSITIONS = [
  { value: 1, key: 'operations.bannerPositions.p1' },
  { value: 3, key: 'operations.bannerPositions.p3' },
  { value: 5, key: 'operations.bannerPositions.p5' },
  { value: 8, key: 'operations.bannerPositions.p8' },
  { value: 10, key: 'operations.bannerPositions.p10' },
] as const;
const SPEEDS = [
  { value: 0, key: 'operations.bannerSpeeds.s0' },
  { value: 1, key: 'operations.bannerSpeeds.s1' },
  { value: 2, key: 'operations.bannerSpeeds.s2' },
  { value: 3, key: 'operations.bannerSpeeds.s3' },
  { value: 4, key: 'operations.bannerSpeeds.s4' },
  { value: 5, key: 'operations.bannerSpeeds.s5' },
] as const;
const REPEATS = [0, 1, 2, 3, 5, 10] as const;
const RESOLUTIONS = ['3840x2160', '1920x1080', '1280x720', '960x540', '640x360'];

export const BannerPanel: FC<BannerPanelProps> = ({
  mcuId = '',
  conf,
  parts = [],
  selectedIds,
  pendingRecording = false,
  onToggleRecording,
  onSendMessage,
  onSaveMediaConfig,
  requestedSubTab = null,
  say,
}) => {
  const { t } = useTranslation();
  const [subTab, setSubTab] = useState<'banner' | 'media' | 'recording' | 'modchat'>('banner');
  const lastHandledReqSeqRef = useRef<number>(0);

  // 1. Banner state
  const [bannerText, setBannerText] = useState('');
  const [size, setSize] = useState<number>(6);
  const [position, setPosition] = useState<number>(1);
  const [speed, setSpeed] = useState<number>(2);
  const [repeat, setRepeat] = useState<number>(2);
  const [opacity, setOpacity] = useState<number>(80);
  const [color, setColor] = useState('#ffffff');
  const [background, setBackground] = useState('#000000');
  const [sending, setSending] = useState(false);

  // 2. Vinteo 2.42.4 Media Config + Room Audio Channels
  const [mediaCfg, setMediaCfg] = useState<ConferenceMediaConfig>({
    anonymousBandwidth: conf.anonymousBandwidth ?? conf.maxBandwidthTx ?? 2048,
    anonymousResolution: conf.anonymousResolution ?? '1280x720',
    anonymousFPS: conf.anonymousFPS ?? 30,
    micOff: !!conf.micOff,
    reCall: !!conf.reCall,
    displayWatermark: conf.displayWatermark !== false,
    showSelfVideo: !!conf.showSelfVideo,
    autoLayout: conf.autoLayout !== false,
    cropVideo: !!conf.cropVideo,
    recordingIndication: conf.recordingIndication !== false,
  });
  const [savingCfg, setSavingCfg] = useState(false);

  const [audioCh, setAudioCh] = useState<ConferenceAudioChannels>({ enabled: false, channels: [] });
  const [newChName, setNewChName] = useState('');
  const [newChCode, setNewChCode] = useState('');
  const [savingAudio, setSavingAudio] = useState(false);

  // 3. Moderator & Conference Chat
  const [modCfg, setModCfg] = useState<ConferenceModeratorConfig>({
    conference: String(conf.id),
    moderator: null,
    moderators: [],
    allowSelfModerate: false,
  });
  const [chatMsgs, setChatMsgs] = useState<ConferenceChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [loadingSub, setLoadingSub] = useState(false);

  // Sync conference props when switching room
  useEffect(() => {
    const t = window.setTimeout(() => {
      setMediaCfg({
        anonymousBandwidth: conf.anonymousBandwidth ?? conf.maxBandwidthTx ?? 2048,
        anonymousResolution: conf.anonymousResolution ?? '1280x720',
        anonymousFPS: conf.anonymousFPS ?? 30,
        micOff: !!conf.micOff,
        reCall: !!conf.reCall,
        displayWatermark: conf.displayWatermark !== false,
        showSelfVideo: !!conf.showSelfVideo,
        autoLayout: conf.autoLayout !== false,
        cropVideo: !!conf.cropVideo,
        recordingIndication: conf.recordingIndication !== false,
      });
    }, 0);
    return () => window.clearTimeout(t);
  }, [conf.id, conf.anonymousBandwidth, conf.anonymousResolution, conf.anonymousFPS, conf.micOff, conf.reCall, conf.displayWatermark, conf.showSelfVideo, conf.autoLayout, conf.cropVideo, conf.recordingIndication, conf.maxBandwidthTx]);

  const confId = String(conf.id);

  useEffect(() => {
    if (!requestedSubTab || requestedSubTab.confId !== confId) return;
    if (lastHandledReqSeqRef.current === requestedSubTab.seq) return;
    lastHandledReqSeqRef.current = requestedSubTab.seq;
    const targetSubTab = requestedSubTab.subTab;
    const timer = window.setTimeout(() => {
      setSubTab(targetSubTab);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [requestedSubTab, confId]);

  const loadMediaExtras = useCallback(async () => {
    if (!mcuId || !confId) return;
    setLoadingSub(true);
    try {
      const ch = await opsApi.getAudioChannels(mcuId, confId);
      if (ch) setAudioCh(ch);
    } catch {
      /* ignore if unsupported */
    } finally {
      setLoadingSub(false);
    }
  }, [mcuId, confId]);

  const loadModChat = useCallback(async () => {
    if (!mcuId || !confId) return;
    setLoadingSub(true);
    try {
      const [mRes, cRes] = await Promise.allSettled([
        opsApi.getConferenceModerator(mcuId, confId),
        opsApi.listChatMessages(mcuId, confId),
      ]);
      if (mRes.status === 'fulfilled' && mRes.value) setModCfg(mRes.value);
      if (cRes.status === 'fulfilled' && Array.isArray(cRes.value)) setChatMsgs(cRes.value);
    } finally {
      setLoadingSub(false);
    }
  }, [mcuId, confId]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      if (subTab === 'media') void loadMediaExtras();
      else if (subTab === 'modchat') void loadModChat();
    }, 0);
    return () => window.clearTimeout(t);
  }, [subTab, loadMediaExtras, loadModChat]);

  const handleClear = async () => {
    if (!conf.active || sending) return;
    setSending(true);
    try {
      await onSendMessage('', selectedIds.length ? selectedIds : undefined, { clear: true });
    } finally {
      setSending(false);
    }
  };

  const handleSaveAudioChannels = async (next: ConferenceAudioChannels) => {
    if (!mcuId) return;
    setSavingAudio(true);
    try {
      const saved = await opsApi.updateAudioChannels(mcuId, confId, next);
      setAudioCh(saved);
      say?.(t('operations.mediaConfigSaved'));
    } catch (err) {
      say?.(err instanceof Error ? err.message : t('operations.mediaConfigError'), 'error');
    } finally {
      setSavingAudio(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {/* Sub-navigation keeping room config compact and uncluttered */}
      <div className="ops-segmented" style={{ alignSelf: 'flex-start', flexWrap: 'wrap' }}>
        <button
          type="button"
          className={`ops-segmented__btn${subTab === 'banner' ? ' ops-segmented__btn--active' : ''}`}
          onClick={() => setSubTab('banner')}
        >
          <MessageSquare size={11} color="var(--icon-sky)" />
          <span>{t('operations.bannerSubTabs.banner')}</span>
        </button>
        <button
          type="button"
          className={`ops-segmented__btn${subTab === 'media' ? ' ops-segmented__btn--active' : ''}`}
          onClick={() => setSubTab('media')}
        >
          <SlidersHorizontal size={11} color="var(--icon-indigo)" />
          <span>{t('operations.bannerSubTabs.media')}</span>
        </button>
        <button
          type="button"
          className={`ops-segmented__btn${subTab === 'recording' ? ' ops-segmented__btn--active' : ''}`}
          onClick={() => setSubTab('recording')}
        >
          <Video size={11} color={conf.recording ? 'var(--icon-red)' : 'var(--icon-teal)'} />
          <span>{t('operations.bannerSubTabs.recording')}</span>
          {conf.recording && <Circle size={7} fill="var(--status-danger)" color="var(--status-danger)" />}
        </button>
        <button
          type="button"
          className={`ops-segmented__btn${subTab === 'modchat' ? ' ops-segmented__btn--active' : ''}`}
          onClick={() => setSubTab('modchat')}
        >
          <ShieldCheck size={11} color="var(--icon-amber)" />
          <span>{t('operations.bannerSubTabs.modchat')}</span>
        </button>
      </div>

      {/* TAB 1: BANNER */}
      {subTab === 'banner' && (
        <div className="ops-subpanel" style={{ padding: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: 12 }}>
            <MessageSquare size={13} color="var(--icon-sky)" />
            {t('operations.bannerHeading')}
          </div>
          <form
            style={{ display: 'flex', flexDirection: 'column', gap: 8 }}
            onSubmit={async (e) => {
              e.preventDefault();
              if (!conf.active || sending || !bannerText.trim()) return;
              setSending(true);
              try {
                const ok = await onSendMessage(
                  bannerText.trim(),
                  selectedIds.length ? selectedIds : undefined,
                  { size, position, speed, repeat, opacity, color, background }
                );
                if (ok !== false) setBannerText('');
              } finally {
                setSending(false);
              }
            }}
          >
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <input
                className="ops-input ops-input--sm"
                style={{ flex: '1 1 200px', minWidth: 0 }}
                aria-label={t('operations.bannerInputAria')}
                placeholder={t('operations.bannerInputPlaceholder')}
                value={bannerText}
                onChange={(e) => setBannerText(e.target.value)}
              />
              <button type="submit" className="ops-btn ops-btn--sm ops-btn--primary" disabled={!conf.active || sending || !bannerText.trim()}>
                {sending ? t('operations.bannerSending') : t('operations.bannerSend')}
              </button>
              <button
                type="button"
                className="ops-btn ops-btn--sm ops-btn--red-soft"
                disabled={!conf.active || sending}
                onClick={() => void handleClear()}
                title={t('operations.bannerClearTitle')}
              >
                {t('operations.bannerClear')}
              </button>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, fontSize: 11 }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: 'var(--text-secondary)' }}>
                <span>{t('operations.bannerSize')}</span>
                <select className="ops-select ops-select--sm" value={size} onChange={(e) => setSize(Number(e.target.value))} style={{ width: 72 }}>
                  {FONT_SIZES.map((sz) => <option key={sz} value={sz}>{t('operations.bannerSizeLevel', { n: sz })}</option>)}
                </select>
              </label>

              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: 'var(--text-secondary)' }}>
                <span>{t('operations.bannerPosition')}</span>
                <select className="ops-select ops-select--sm" value={position} onChange={(e) => setPosition(Number(e.target.value))} style={{ width: 116 }}>
                  {POSITIONS.map((pos) => <option key={pos.value} value={pos.value}>{t(pos.key)}</option>)}
                </select>
              </label>

              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: 'var(--text-secondary)' }}>
                <span>{t('operations.bannerSpeed')}</span>
                <select className="ops-select ops-select--sm" value={speed} onChange={(e) => setSpeed(Number(e.target.value))} style={{ width: 108 }}>
                  {SPEEDS.map((sp) => <option key={sp.value} value={sp.value}>{t(sp.key)}</option>)}
                </select>
              </label>

              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: 'var(--text-secondary)' }}>
                <span>{t('operations.bannerRepeat')}</span>
                <select className="ops-select ops-select--sm" value={repeat} onChange={(e) => setRepeat(Number(e.target.value))} style={{ width: 84 }}>
                  {REPEATS.map((rep) => (
                    <option key={rep} value={rep}>
                      {rep === 0 ? t('operations.bannerRepeatCont') : t('operations.bannerRepeatTimes', { n: rep })}
                    </option>
                  ))}
                </select>
              </label>

              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: 'var(--text-secondary)' }}>
                <span>{t('operations.bannerOpacity')}</span>
                <select className="ops-select ops-select--sm" value={opacity} onChange={(e) => setOpacity(Number(e.target.value))} style={{ width: 64 }}>
                  {[0, 30, 50, 80, 100].map((op) => <option key={op} value={op}>{op}%</option>)}
                </select>
              </label>

              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: 'var(--text-secondary)' }}>
                <span>{t('operations.bannerTextColor')}</span>
                <input type="color" value={color} onChange={(e) => setColor(e.target.value)} style={{ width: 22, height: 20, padding: 0, border: '1px solid var(--border-default)' }} />
              </label>

              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: 'var(--text-secondary)' }}>
                <span>{t('operations.bannerBgColor')}</span>
                <input type="color" value={background} onChange={(e) => setBackground(e.target.value)} style={{ width: 22, height: 20, padding: 0, border: '1px solid var(--border-default)' }} />
              </label>
            </div>
          </form>
          <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
            {selectedIds.length > 0
              ? t('operations.bannerScopeSelected', { count: selectedIds.length })
              : t('operations.bannerScopeAll')}
          </div>
        </div>
      )}

      {/* TAB 2: VINTEO MEDIA CONFIG + ROOM AUDIO CHANNELS */}
      {subTab === 'media' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 8 }}>
          <div className="ops-subpanel" style={{ padding: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: 12 }}>
                <SlidersHorizontal size={13} color="var(--icon-indigo)" />
                {t('operations.mediaSectionTitle')}
              </span>
              <span className="ops-mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>#{conf.number || conf.id}</span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 6, fontSize: 11 }}>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                <span style={{ color: 'var(--text-secondary)' }}>{t('operations.mediaBandwidth')}</span>
                <select
                  className="ops-select ops-select--sm"
                  value={mediaCfg.anonymousBandwidth ?? 2048}
                  onChange={(e) => setMediaCfg((c) => ({ ...c, anonymousBandwidth: Number(e.target.value) }))}
                >
                  {BANDWIDTH_KBPS_OPTIONS.map((v) => <option key={v} value={v}>{v} kbps</option>)}
                </select>
              </label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                <span style={{ color: 'var(--text-secondary)' }}>{t('operations.mediaResolution')}</span>
                <select
                  className="ops-select ops-select--sm"
                  value={mediaCfg.anonymousResolution || '1280x720'}
                  onChange={(e) => setMediaCfg((c) => ({ ...c, anonymousResolution: e.target.value }))}
                >
                  {RESOLUTIONS.map((r) => <option key={r} value={r}>{r}</option>)}
                </select>
              </label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                <span style={{ color: 'var(--text-secondary)' }}>{t('operations.mediaFps')}</span>
                <select
                  className="ops-select ops-select--sm"
                  value={mediaCfg.anonymousFPS ?? 30}
                  onChange={(e) => setMediaCfg((c) => ({ ...c, anonymousFPS: Number(e.target.value) }))}
                >
                  {[15, 25, 30, 50, 60].map((f) => <option key={f} value={f}>{f} fps</option>)}
                </select>
              </label>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '5px 10px', fontSize: 11.5 }}>
              {(
                [
                  ['micOff', t('operations.mediaMicOff')],
                  ['reCall', t('operations.mediaReCall')],
                  ['displayWatermark', t('operations.mediaWatermark')],
                  ['showSelfVideo', t('operations.mediaSelfVideo')],
                  ['autoLayout', t('operations.mediaAutoLayout')],
                  ['cropVideo', t('operations.mediaCropVideo')],
                  ['recordingIndication', t('operations.mediaRecordingIndication')],
                ] as const
              ).map(([key, label]) => (
                <label key={key} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={Boolean(mediaCfg[key])}
                    onChange={(e) => setMediaCfg((c) => ({ ...c, [key]: e.target.checked }))}
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="ops-btn ops-btn--xs ops-btn--primary"
                disabled={savingCfg || !onSaveMediaConfig}
                onClick={async () => {
                  if (!onSaveMediaConfig) return;
                  setSavingCfg(true);
                  try {
                    await onSaveMediaConfig(mediaCfg);
                  } finally {
                    setSavingCfg(false);
                  }
                }}
              >
                {savingCfg ? <Loader2 size={11} className="ops-spin" /> : <Save size={11} />} {t('operations.saveMediaConfig')}
              </button>
            </div>
          </div>

          <div className="ops-subpanel" style={{ padding: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: 12 }}>
                <Headphones size={13} color="var(--icon-teal)" />
                {t('operations.audioChannelsTitle')}
                {loadingSub && <Loader2 size={11} color="var(--icon-sky)" className="ops-spin" />}
              </span>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={!!audioCh.enabled}
                  disabled={savingAudio}
                  onChange={(e) => void handleSaveAudioChannels({ ...audioCh, enabled: e.target.checked })}
                />
                {t('operations.enableAudioChannels')}
              </label>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 110, overflowY: 'auto' }}>
              {audioCh.channels.length === 0 ? (
                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{t('operations.emptyAudioChannels')}</div>
              ) : (
                audioCh.channels.map((ch) => (
                  <div key={String(ch.id)} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '3px 6px', backgroundColor: 'var(--surface-sub)', fontSize: 11 }}>
                    <span>
                      <b>{ch.name}</b> <span className="ops-mono" style={{ color: 'var(--text-muted)' }}>({String(ch.code || ch.id)})</span>
                    </span>
                    <button
                      type="button"
                      className="ops-icon-btn"
                      style={{ width: 20, height: 20 }}
                      disabled={savingAudio}
                      onClick={() =>
                        void handleSaveAudioChannels({
                          ...audioCh,
                          channels: audioCh.channels.filter((x) => String(x.id) !== String(ch.id)),
                        })
                      }
                    >
                      <Trash2 size={10} color="var(--icon-red)" />
                    </button>
                  </div>
                ))
              )}
            </div>

            <div style={{ display: 'flex', gap: 4 }}>
              <input
                className="ops-input ops-input--sm"
                style={{ flex: 1 }}
                placeholder={t('operations.channelNamePlaceholder')}
                value={newChName}
                onChange={(e) => setNewChName(e.target.value)}
              />
              <input
                className="ops-input ops-input--sm ops-mono"
                style={{ width: 64 }}
                placeholder={t('operations.channelCodePlaceholder')}
                value={newChCode}
                onChange={(e) => setNewChCode(e.target.value)}
              />
              <button
                type="button"
                className="ops-btn ops-btn--xs ops-btn--sky-soft"
                disabled={savingAudio || !newChName.trim()}
                onClick={() => {
                  const id = (newChCode.trim() || newChName.trim().toLowerCase().replace(/\s+/g, '_')).slice(0, 20);
                  const next: ConferenceAudioChannels = {
                    ...audioCh,
                    enabled: true,
                    channels: [...audioCh.channels, { id, name: newChName.trim(), code: newChCode.trim() || id, enabled: true }],
                  };
                  setNewChName('');
                  setNewChCode('');
                  void handleSaveAudioChannels(next);
                }}
              >
                <Plus size={11} /> {t('operations.addChannel')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: RECORDING CONFIG */}
      {subTab === 'recording' && (
        <RecordingConfigPanel
          mcuId={mcuId}
          conf={conf}
          pendingToggle={pendingRecording}
          onToggleRecording={onToggleRecording}
          say={say}
        />
      )}

      {/* TAB 4: MODERATOR & LIVE CONFERENCE CHAT */}
      {subTab === 'modchat' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(240px, 1fr) minmax(300px, 1.4fr)', gap: 8 }}>
          <div className="ops-subpanel" style={{ padding: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: 12 }}>
              <ShieldCheck size={13} color="var(--icon-amber)" /> {t('operations.modSectionTitle')}
            </div>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 11.5 }}>
              <span style={{ color: 'var(--text-secondary)' }}>{t('operations.modPrimaryLabel')}</span>
              <select
                className="ops-select ops-select--sm"
                value={modCfg.moderator || ''}
                onChange={(e) => setModCfg((m) => ({ ...m, moderator: e.target.value || null }))}
              >
                <option value="">{t('operations.modUnassigned')}</option>
                {parts.slice(0, 120).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name || p.id} ({p.id}) {p.online ? '●' : ''}
                  </option>
                ))}
              </select>
            </label>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11.5, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={!!modCfg.allowSelfModerate}
                onChange={(e) => setModCfg((m) => ({ ...m, allowSelfModerate: e.target.checked }))}
              />
              {t('operations.allowSelfModerate')}
            </label>
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="ops-btn ops-btn--xs ops-btn--primary"
                disabled={!mcuId}
                onClick={async () => {
                  try {
                    const saved = await opsApi.setConferenceModerator(mcuId, confId, modCfg);
                    setModCfg(saved);
                    say?.(t('operations.modSavedToast'));
                  } catch (err) {
                    say?.(err instanceof Error ? err.message : t('operations.modSaveError'), 'error');
                  }
                }}
              >
                <Save size={11} /> {t('operations.saveModBtn')}
              </button>
            </div>
          </div>

          <div className="ops-subpanel" style={{ padding: 10, display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: 12 }}>
                <MessageSquare size={13} color="var(--icon-sky)" /> {t('operations.chatSectionTitle', { count: chatMsgs.length })}
              </span>
              <button type="button" className="ops-btn ops-btn--xs" onClick={() => void loadModChat()}>
                <RefreshCw size={10} color="var(--icon-sky)" />
              </button>
            </div>
            <div style={{ flex: 1, minHeight: 90, maxHeight: 150, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4, padding: 4, backgroundColor: 'var(--surface-sub)' }}>
              {chatMsgs.length === 0 ? (
                <div style={{ fontSize: 11, color: 'var(--text-muted)', textAlign: 'center', padding: 14 }}>{t('operations.chatEmpty')}</div>
              ) : (
                chatMsgs.map((m) => (
                  <div key={m.id} style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 6, fontSize: 11.5, padding: '3px 6px', backgroundColor: 'var(--surface-panel)', border: '1px solid var(--border-subtle)' }}>
                    <div style={{ minWidth: 0 }}>
                      <span style={{ fontWeight: 700, color: 'var(--text-accent)' }}>{m.senderName || m.sender}</span>
                      <span style={{ marginLeft: 6, fontSize: 10, color: 'var(--text-dim)' }}>{m.timestamp ? new Date(m.timestamp).toLocaleTimeString(getIntlLocale()) : ''}</span>
                      <div style={{ wordBreak: 'break-word' }}>{m.text}</div>
                    </div>
                    <button
                      type="button"
                      className="ops-icon-btn"
                      style={{ width: 18, height: 18, flexShrink: 0 }}
                      title={t('operations.chatDeleteTitle')}
                      onClick={async () => {
                        await opsApi.deleteChatMessage(mcuId, confId, m.id);
                        setChatMsgs((cur) => cur.filter((x) => x.id !== m.id));
                      }}
                    >
                      <Trash2 size={10} color="var(--icon-red)" />
                    </button>
                  </div>
                ))
              )}
            </div>
            <form
              style={{ display: 'flex', gap: 4 }}
              onSubmit={async (e) => {
                e.preventDefault();
                if (!chatInput.trim() || !mcuId) return;
                const sent = await opsApi.sendChatMessage(mcuId, confId, chatInput.trim());
                setChatMsgs((cur) => [...cur, sent]);
                setChatInput('');
              }}
            >
              <input
                className="ops-input ops-input--sm"
                style={{ flex: 1 }}
                placeholder={t('operations.chatPlaceholder')}
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
              />
              <button type="submit" className="ops-btn ops-btn--xs ops-btn--primary" disabled={!chatInput.trim() || !mcuId}>
                <Send size={11} /> {t('operations.chatSend')}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
