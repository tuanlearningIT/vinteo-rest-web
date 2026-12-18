// Advanced Vinteo 2.42.4 Participant Control Modal: Settings/Watermark/Titer/StatusBar/Snapshot, Personal Layout, Interpreter Audio Channels.
import { useEffect, useMemo, useRef, useState, type FC } from 'react';
import {
  Camera,
  Eye,
  EyeOff,
  Headphones,
  LayoutGrid,
  MessageSquare,
  RefreshCw,
  Save,
  SlidersHorizontal,
  Type,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { RmxModal } from '@/components/RmxModal';
import { SmartLayoutPicker } from '@/components/SmartLayoutPicker';
import {
  useConferenceAudioChannelsQuery,
  useParticipantAudioChannelsQuery,
  useParticipantSettingsQuery,
  usePersonalLayoutQuery,
  useSavePersonalLayoutMutation,
  useShowParticipantStatusBarMutation,
  useShowParticipantTiterMutation,
  useUpdateParticipantAudioChannelsMutation,
  useUpdateParticipantSettingsMutation,
  useUpdateParticipantWatermarkMutation,
} from '@/queries';
import { opsApi } from '@/services';
import {
  MOSAICS,
  type ParticipantAudioChannels,
  type ParticipantInfo,
  type ParticipantSettings,
  type PersonalLayoutConfig,
} from '@/types/vinteo';
import { getErrorMessage } from '@/utils/formatters';

export interface ParticipantAdvancedModalProps {
  mcuId: string;
  confId: string;
  participant: ParticipantInfo;
  participants: ParticipantInfo[];
  onAction: (action: string, ids: string[], on?: boolean) => Promise<void>;
  onClose: () => void;
  say: (text: string, level?: 'info' | 'warn' | 'error') => void;
}

type ModalTab = 'settings' | 'layout' | 'audio';

export const ParticipantAdvancedModal: FC<ParticipantAdvancedModalProps> = ({
  mcuId,
  confId,
  participant,
  participants,
  onAction,
  onClose,
  say,
}) => {
  const { t } = useTranslation();
  const pid = String(participant.id);
  const [tab, setTab] = useState<ModalTab>('settings');
  const personalAutoOption = useMemo(
    () => ({ code: 'auto', label: t('participants.advPersonalAutoLabel') }),
    [t]
  );

  // React Query loaders
  const settingsQuery = useParticipantSettingsQuery(mcuId, confId, pid, tab === 'settings');
  const layoutQuery = usePersonalLayoutQuery(mcuId, confId, pid, tab === 'layout');
  const roomChannelsQuery = useConferenceAudioChannelsQuery(mcuId, confId, tab === 'audio');
  const partAudioQuery = useParticipantAudioChannelsQuery(mcuId, confId, pid, tab === 'audio');

  // React Query mutations
  const saveSettingsMut = useUpdateParticipantSettingsMutation(mcuId, confId, pid);
  const saveWatermarkMut = useUpdateParticipantWatermarkMutation(mcuId, confId, pid);
  const showTiterMut = useShowParticipantTiterMutation(mcuId, confId, pid);
  const showStatusBarMut = useShowParticipantStatusBarMutation(mcuId, confId, pid);
  const saveLayoutMut = useSavePersonalLayoutMutation(mcuId, confId, pid);
  const saveAudioMut = useUpdateParticipantAudioChannelsMutation(mcuId, confId, pid);

  // Warn once per query error
  const warnedErrRef = useRef<{ settings?: unknown; layout?: unknown; audio?: unknown }>({});
  useEffect(() => {
    if (settingsQuery.error && warnedErrRef.current.settings !== settingsQuery.error) {
      warnedErrRef.current.settings = settingsQuery.error;
      say(t('participants.advLoadSettingsErr', { err: getErrorMessage(settingsQuery.error) }), 'warn');
    }
  }, [settingsQuery.error, say, t]);

  useEffect(() => {
    if (layoutQuery.error && warnedErrRef.current.layout !== layoutQuery.error) {
      warnedErrRef.current.layout = layoutQuery.error;
      say(t('participants.advLoadLayoutErr', { err: getErrorMessage(layoutQuery.error) }), 'warn');
    }
  }, [layoutQuery.error, say, t]);

  useEffect(() => {
    if (partAudioQuery.error && warnedErrRef.current.audio !== partAudioQuery.error) {
      warnedErrRef.current.audio = partAudioQuery.error;
      say(t('participants.advLoadAudioErr', { err: getErrorMessage(partAudioQuery.error) }), 'warn');
    }
  }, [partAudioQuery.error, say, t]);

  // Derived baselines + local draft overrides
  const baseSettings = useMemo<ParticipantSettings>(
    () => ({
      txBandwidth: participant.stats?.txBitrate || 1024,
      rxBandwidth: participant.stats?.rxBitrate || 1024,
      txResolution: participant.stats?.txResolution || '1280x720',
      rxResolution: participant.stats?.rxResolution || '1280x720',
      txFPS: participant.stats?.txFPS || 30,
      rxFPS: participant.stats?.rxFPS || 30,
      inVolume: 100,
      outVolume: 100,
      watermark: participant.watermark || '',
      ...(settingsQuery.data && typeof settingsQuery.data === 'object' ? settingsQuery.data : {}),
    }),
    [participant, settingsQuery.data]
  );
  const [settingsDraft, setSettingsDraft] = useState<Partial<ParticipantSettings> | null>(null);
  const settings = useMemo<ParticipantSettings>(
    () => ({ ...baseSettings, ...settingsDraft }),
    [baseSettings, settingsDraft]
  );

  const [watermarkDraft, setWatermarkDraft] = useState<string | null>(null);
  const watermarkText = watermarkDraft ?? settingsQuery.data?.watermark ?? participant.watermark ?? '';

  const [titerText, setTiterText] = useState(participant.name || participant.id);
  const [titerDuration, setTiterDuration] = useState(5);
  const [statusBarText, setStatusBarText] = useState('');
  const [snapDir, setSnapDir] = useState<'in' | 'out'>('in');
  const [snapNonce, setSnapNonce] = useState(() => Date.now());

  const basePersonalLayout = useMemo<PersonalLayoutConfig>(() => {
    const l = layoutQuery.data;
    if (!l || typeof l !== 'object') {
      return { layout: 'auto', mosaic: 'auto', cells: [], hideSelf: false };
    }
    const code = l.layout || l.mosaic || 'auto';
    return {
      layout: code,
      mosaic: code,
      cells: Array.isArray(l.cells) ? l.cells : Array.isArray(l.positions) ? l.positions : [],
      hideSelf: !!l.hideSelf,
    };
  }, [layoutQuery.data]);
  const [layoutDraft, setLayoutDraft] = useState<PersonalLayoutConfig | null>(null);
  const personalLayout = layoutDraft ?? basePersonalLayout;

  const roomChannels = roomChannelsQuery.data ?? { enabled: false, channels: [] };
  const basePartAudio = useMemo<ParticipantAudioChannels>(
    () => ({
      listenChannel: '',
      speakChannel: '',
      ...(partAudioQuery.data && typeof partAudioQuery.data === 'object' ? partAudioQuery.data : {}),
    }),
    [partAudioQuery.data]
  );
  const [audioDraft, setAudioDraft] = useState<Partial<ParticipantAudioChannels> | null>(null);
  const partAudio = useMemo<ParticipantAudioChannels>(
    () => ({ ...basePartAudio, ...audioDraft }),
    [basePartAudio, audioDraft]
  );

  const loading =
    (tab === 'settings' && settingsQuery.isLoading) ||
    (tab === 'layout' && layoutQuery.isLoading) ||
    (tab === 'audio' && (roomChannelsQuery.isLoading || partAudioQuery.isLoading));
  const saving =
    saveSettingsMut.isPending ||
    saveWatermarkMut.isPending ||
    showTiterMut.isPending ||
    showStatusBarMut.isPending ||
    saveLayoutMut.isPending ||
    saveAudioMut.isPending;

  const sortedParticipants = useMemo(
    () =>
      [...participants].sort((a, b) => {
        if (!!a.online !== !!b.online) return a.online ? -1 : 1;
        return (a.name || a.id).localeCompare(b.name || b.id);
      }),
    [participants]
  );

  const activeLayoutCode = personalLayout.layout || personalLayout.mosaic || 'auto';
  const selectedMosaicMeta = useMemo(
    () => (activeLayoutCode && MOSAICS[activeLayoutCode] ? MOSAICS[activeLayoutCode] : null),
    [activeLayoutCode]
  );
  const slotCount = selectedMosaicMeta && !selectedMosaicMeta.auto ? selectedMosaicMeta.cells.length : 0;
  const [focusedSlotIdx, setFocusedSlotIdx] = useState<number | null>(null);
  const slotSelectRefs = useRef<Array<HTMLSelectElement | null>>([]);

  const participantNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of participants) map.set(String(p.id), p.name || String(p.id));
    return map;
  }, [participants]);

  const slotIndexByPid = useMemo(() => {
    const map = new Map<string, number>();
    if (!slotCount) return map;
    for (let i = 0; i < slotCount; i++) {
      const assigned = personalLayout.cells?.[i];
      if (assigned && !map.has(assigned)) map.set(assigned, i);
    }
    return map;
  }, [personalLayout.cells, slotCount]);

  const hasPinnedPersonalSlot = useMemo(
    () => slotCount > 0 && Array.from({ length: slotCount }, (_, i) => personalLayout.cells?.[i]).some(Boolean),
    [personalLayout.cells, slotCount]
  );

  const snapUrl = `${opsApi.participantSnapshotUrl(mcuId, confId, pid, snapDir)}&t=${snapNonce}`;

  const saveSettings = async () => {
    try {
      await saveSettingsMut.mutateAsync(settings);
      setSettingsDraft(null);
      say(t('participants.advSettingsSaved', { name: participant.name || pid }), 'info');
    } catch (err) {
      say(t('participants.advSettingsErr', { err: getErrorMessage(err) }), 'error');
    }
  };

  const saveWatermark = async () => {
    try {
      await saveWatermarkMut.mutateAsync(watermarkText.trim());
      setWatermarkDraft(null);
      say(t('participants.advWatermarkSaved', { name: participant.name || pid }), 'info');
    } catch (err) {
      say(t('participants.advWatermarkErr', { err: getErrorMessage(err) }), 'error');
    }
  };

  const triggerTiter = async () => {
    try {
      await showTiterMut.mutateAsync({
        text: titerText.trim() || participant.name || pid,
        duration: Math.max(1, Math.min(120, Number(titerDuration) || 5)),
      });
      say(t('participants.advTiterSaved', { name: participant.name || pid }), 'info');
    } catch (err) {
      say(t('participants.advTiterErr', { err: getErrorMessage(err) }), 'error');
    }
  };

  const triggerStatusBar = async () => {
    try {
      await showStatusBarMut.mutateAsync({
        text: statusBarText.trim() || undefined,
        show: true,
      });
      say(t('participants.advStatusBarSaved', { name: participant.name || pid }), 'info');
    } catch (err) {
      say(t('participants.advStatusBarErr', { err: getErrorMessage(err) }), 'error');
    }
  };

  const savePersonalLayout = async () => {
    try {
      const normalizedCells = slotCount
        ? Array.from({ length: slotCount }, (_, i) => personalLayout.cells?.[i] || null)
        : [];
      await saveLayoutMut.mutateAsync({
        layout: activeLayoutCode,
        mosaic: activeLayoutCode,
        cells: normalizedCells,
        hideSelf: !!personalLayout.hideSelf,
      });
      setLayoutDraft(null);
      say(t('participants.advLayoutSaved', { name: participant.name || pid }), 'info');
    } catch (err) {
      say(t('participants.advLayoutErr', { err: getErrorMessage(err) }), 'error');
    }
  };

  const savePartAudio = async () => {
    try {
      await saveAudioMut.mutateAsync({
        listenChannel: partAudio.listenChannel || null,
        speakChannel: partAudio.speakChannel || null,
      });
      setAudioDraft(null);
      say(t('participants.advAudioSaved', { name: participant.name || pid }), 'info');
    } catch (err) {
      say(t('participants.advAudioErr', { err: getErrorMessage(err) }), 'error');
    }
  };

  const channelOptions =
    (partAudio.availableChannels?.length ? partAudio.availableChannels : roomChannels.channels) || [];

  return (
    <RmxModal
      title={
        <>
          <SlidersHorizontal size={14} color="var(--icon-indigo)" />
          {t('participants.advancedModalTitle', { name: participant.name || pid })}
        </>
      }
      ariaLabel={t('participants.advancedModalAria', { name: participant.name || pid })}
      width={680}
      onClose={onClose}
      bodyStyle={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 10, maxHeight: '78vh', overflowY: 'auto' }}
      footer={
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
          <span className="ops-mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
            {pid} · {participant.protocol || 'SIP'} · {participant.online ? t('participants.quickSelectConnected') : t('participants.statusDisconnected')}
          </span>
          <button type="button" className="ops-btn ops-btn--sm" onClick={onClose}>
            {t('common.close')}
          </button>
        </div>
      }
    >
      {/* Sub-tabs */}
      <div className="ops-workbench-tabs" style={{ marginBottom: 2 }}>
        <button
          type="button"
          className={`ops-workbench-tab${tab === 'settings' ? ' ops-workbench-tab--active' : ''}`}
          onClick={() => setTab('settings')}
        >
          <SlidersHorizontal size={12} color="var(--icon-indigo)" /> {t('participants.advTabSettings')}
        </button>
        <button
          type="button"
          className={`ops-workbench-tab${tab === 'layout' ? ' ops-workbench-tab--active' : ''}`}
          onClick={() => setTab('layout')}
        >
          <LayoutGrid size={12} color="var(--icon-sky)" /> {t('participants.advTabLayout')}
        </button>
        <button
          type="button"
          className={`ops-workbench-tab${tab === 'audio' ? ' ops-workbench-tab--active' : ''}`}
          onClick={() => setTab('audio')}
        >
          <Headphones size={12} color="var(--icon-teal)" /> {t('participants.advTabAudio')}
        </button>
      </div>

      {loading && (
        <div style={{ fontSize: 11.5, color: 'var(--text-muted)', padding: '4px 0' }}>
          {t('participants.advLoading')}
        </div>
      )}

      {/* TAB 1: SETTINGS, WATERMARK, HIDE/SHOW, TITER, STATUS BAR, SNAPSHOT */}
      {tab === 'settings' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            {/* Left: Video / Audio Settings */}
            <div className="ops-panel" style={{ padding: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ fontSize: 12, fontWeight: 700 }}>{t('participants.advTxSettingsHeading')}</div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                <label style={{ fontSize: 11, display: 'flex', flexDirection: 'column', gap: 3 }}>
                  {t('participants.advTxRes')}
                  <select
                    className="ops-select"
                    value={settings.txResolution || '1280x720'}
                    onChange={(e) => setSettingsDraft((d) => ({ ...d, txResolution: e.target.value }))}
                  >
                    <option value="1920x1080">1920x1080 (FullHD)</option>
                    <option value="1280x720">1280x720 (HD)</option>
                    <option value="854x480">854x480 (SD)</option>
                    <option value="640x360">640x360</option>
                  </select>
                </label>
                <label style={{ fontSize: 11, display: 'flex', flexDirection: 'column', gap: 3 }}>
                  {t('participants.advRxRes')}
                  <select
                    className="ops-select"
                    value={settings.rxResolution || '1280x720'}
                    onChange={(e) => setSettingsDraft((d) => ({ ...d, rxResolution: e.target.value }))}
                  >
                    <option value="1920x1080">1920x1080 (FullHD)</option>
                    <option value="1280x720">1280x720 (HD)</option>
                    <option value="854x480">854x480 (SD)</option>
                    <option value="640x360">640x360</option>
                  </select>
                </label>
                <label style={{ fontSize: 11, display: 'flex', flexDirection: 'column', gap: 3 }}>
                  {t('participants.advTxBw')}
                  <input
                    className="ops-input"
                    type="number"
                    min={128}
                    max={8192}
                    step={128}
                    value={settings.txBandwidth ?? 1024}
                    onChange={(e) => setSettingsDraft((d) => ({ ...d, txBandwidth: Number(e.target.value) || 1024 }))}
                  />
                </label>
                <label style={{ fontSize: 11, display: 'flex', flexDirection: 'column', gap: 3 }}>
                  {t('participants.advRxBw')}
                  <input
                    className="ops-input"
                    type="number"
                    min={128}
                    max={8192}
                    step={128}
                    value={settings.rxBandwidth ?? 1024}
                    onChange={(e) => setSettingsDraft((d) => ({ ...d, rxBandwidth: Number(e.target.value) || 1024 }))}
                  />
                </label>
                <label style={{ fontSize: 11, display: 'flex', flexDirection: 'column', gap: 3 }}>
                  {t('participants.advTxFps')}
                  <input
                    className="ops-input"
                    type="number"
                    min={5}
                    max={60}
                    value={settings.txFPS ?? 30}
                    onChange={(e) => setSettingsDraft((d) => ({ ...d, txFPS: Number(e.target.value) || 30 }))}
                  />
                </label>
                <label style={{ fontSize: 11, display: 'flex', flexDirection: 'column', gap: 3 }}>
                  {t('participants.advVolumes')}
                  <div style={{ display: 'flex', gap: 4 }}>
                    <input
                      className="ops-input"
                      style={{ width: '50%' }}
                      type="number"
                      min={0}
                      max={200}
                      value={settings.inVolume ?? 100}
                      onChange={(e) => setSettingsDraft((d) => ({ ...d, inVolume: Number(e.target.value) }))}
                      title={t('participants.advInVolTitle')}
                    />
                    <input
                      className="ops-input"
                      style={{ width: '50%' }}
                      type="number"
                      min={0}
                      max={200}
                      value={settings.outVolume ?? 100}
                      onChange={(e) => setSettingsDraft((d) => ({ ...d, outVolume: Number(e.target.value) }))}
                      title={t('participants.advOutVolTitle')}
                    />
                  </div>
                </label>
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 2 }}>
                <button type="button" className="ops-btn ops-btn--sm ops-btn--primary" disabled={saving || loading} onClick={saveSettings}>
                  <Save size={12} /> {t('participants.advSaveConfig')}
                </button>
                <button
                  type="button"
                  className={`ops-btn ops-btn--sm ${participant.hidden ? 'ops-btn--emerald-soft' : ''}`}
                  disabled={saving || !participant.online}
                  onClick={() => void onAction(participant.hidden ? 'show' : 'hide', [pid], !participant.hidden)}
                >
                  {participant.hidden ? <Eye size={12} /> : <EyeOff size={12} color="var(--icon-amber)" />}
                  {participant.hidden ? t('participants.advShowInLayout') : t('participants.advHideFromLayout')}
                </button>
              </div>
            </div>

            {/* Right: Snapshot + Watermark */}
            <div className="ops-panel" style={{ padding: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                <span style={{ fontSize: 12, fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <Camera size={12} color="var(--icon-teal)" /> {t('participants.advSnapshotHeading')}
                </span>
                <div style={{ display: 'inline-flex', gap: 4 }}>
                  <button
                    type="button"
                    className={`ops-btn ops-btn--xs ${snapDir === 'in' ? 'ops-btn--primary' : ''}`}
                    onClick={() => {
                      setSnapDir('in');
                      setSnapNonce(Date.now());
                    }}
                  >
                    RX
                  </button>
                  <button
                    type="button"
                    className={`ops-btn ops-btn--xs ${snapDir === 'out' ? 'ops-btn--primary' : ''}`}
                    onClick={() => {
                      setSnapDir('out');
                      setSnapNonce(Date.now());
                    }}
                  >
                    TX
                  </button>
                  <button
                    type="button"
                    className="ops-btn ops-btn--xs"
                    title={t('participants.advSnapshotRefresh')}
                    onClick={() => setSnapNonce(Date.now())}
                  >
                    <RefreshCw size={11} color="var(--icon-sky)" />
                  </button>
                </div>
              </div>
              <div
                style={{
                  width: '100%',
                  aspectRatio: '16 / 9',
                  backgroundColor: 'var(--surface-stage)',
                  border: '1px solid var(--border-default)',
                  overflow: 'hidden',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <img
                  src={snapUrl}
                  alt={participant.name || pid}
                  style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                />
              </div>
              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <input
                  className="ops-input"
                  style={{ flex: 1 }}
                  value={watermarkText}
                  onChange={(e) => setWatermarkDraft(e.target.value)}
                  placeholder={t('participants.advWatermarkPlaceholder')}
                />
                <button type="button" className="ops-btn ops-btn--xs ops-btn--primary" disabled={saving || loading} onClick={saveWatermark}>
                  {t('participants.advWatermarkBtn')}
                </button>
              </div>
            </div>
          </div>

          {/* Titer & Status Bar */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div className="ops-panel" style={{ padding: 10, display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ fontSize: 12, fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <Type size={12} color="var(--icon-amber)" /> {t('participants.advTiterHeading')}
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <input
                  className="ops-input"
                  style={{ flex: 1 }}
                  value={titerText}
                  onChange={(e) => setTiterText(e.target.value)}
                  placeholder={t('participants.advTiterPlaceholder')}
                />
                <input
                  className="ops-input"
                  style={{ width: 64 }}
                  type="number"
                  min={1}
                  max={120}
                  value={titerDuration}
                  onChange={(e) => setTiterDuration(Number(e.target.value) || 5)}
                  title={t('participants.advTiterDurationTitle')}
                />
                <button type="button" className="ops-btn ops-btn--sm ops-btn--primary" disabled={saving} onClick={triggerTiter}>
                  {t('participants.advTiterBtn')}
                </button>
              </div>
            </div>

            <div className="ops-panel" style={{ padding: 10, display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ fontSize: 12, fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <MessageSquare size={12} color="var(--icon-sky)" /> {t('participants.advStatusBarHeading')}
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <input
                  className="ops-input"
                  style={{ flex: 1 }}
                  value={statusBarText}
                  onChange={(e) => setStatusBarText(e.target.value)}
                  placeholder={t('participants.advStatusBarPlaceholder')}
                />
                <button type="button" className="ops-btn ops-btn--sm ops-btn--primary" disabled={saving} onClick={triggerStatusBar}>
                  {t('participants.advStatusBarBtn')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: PERSONAL LAYOUT */}
      {tab === 'layout' && (
        <div className="ops-panel" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 12 }}>
              <span style={{ fontWeight: 700, whiteSpace: 'nowrap' }}>{t('participants.advPersonalLayoutLabel')}</span>
              <div style={{ width: 210 }}>
                <SmartLayoutPicker
                  currentCode={activeLayoutCode}
                  onSelect={(code) => {
                    setFocusedSlotIdx(null);
                    setLayoutDraft((prev) => ({ ...(prev ?? basePersonalLayout), layout: code, mosaic: code }));
                  }}
                  fullWidth
                  size="sm"
                  headerTitle={t('participants.advPersonalLayoutHeader')}
                  autoOption={personalAutoOption}
                />
              </div>
            </div>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={!!personalLayout.hideSelf}
                onChange={(e) => {
                  const hide = e.target.checked;
                  setLayoutDraft((prev) => {
                    const base = prev ?? basePersonalLayout;
                    const nextCells = hide && Array.isArray(base.cells)
                      ? base.cells.map((c) => (c === pid ? null : c))
                      : base.cells;
                    return { ...base, hideSelf: hide, cells: nextCells };
                  });
                }}
              />
              {t('participants.advHideSelfLabel')}
            </label>
          </div>

          {activeLayoutCode === 'auto' && (
            <div
              className="ops-subpanel"
              style={{ padding: '8px 10px', fontSize: 11.5, color: 'var(--text-muted)' }}
            >
              {t('participants.advPersonalAutoHint')}
            </div>
          )}

          {activeLayoutCode !== 'auto' && selectedMosaicMeta?.auto && (
            <div
              className="ops-subpanel"
              style={{ padding: '8px 10px', fontSize: 11.5, color: 'var(--text-muted)' }}
            >
              {t('participants.advPersonalAutoMosaicHint')}
            </div>
          )}

          {slotCount > 0 && selectedMosaicMeta && (
            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(170px, 210px) minmax(0, 1fr)', gap: 12, alignItems: 'start' }}>
              {/* Visual mosaic slot map */}
              <div
                style={{
                  position: 'relative',
                  width: '100%',
                  aspectRatio: '16 / 9',
                  backgroundColor: 'var(--surface-stage)',
                  border: '1px solid var(--border-default)',
                  overflow: 'hidden',
                }}
              >
                {selectedMosaicMeta.cells.map((c, idx) => {
                  const assignedId = personalLayout.cells?.[idx] || null;
                  const assignedLabel = assignedId ? participantNameById.get(assignedId) || assignedId : null;
                  const isFocused = focusedSlotIdx === idx;
                  return (
                    <button
                      key={idx}
                      type="button"
                      title={
                        assignedLabel
                          ? `${t('participants.advSlotLabel', { num: idx + 1 })}: ${assignedLabel}`
                          : `${t('participants.advSlotLabel', { num: idx + 1 })}: ${t('participants.advSlotAuto')}`
                      }
                      onClick={() => {
                        setFocusedSlotIdx(idx);
                        slotSelectRefs.current[idx]?.focus();
                      }}
                      style={{
                        position: 'absolute',
                        left: `${c.x * 100}%`,
                        top: `${c.y * 100}%`,
                        width: `${c.w * 100}%`,
                        height: `${c.h * 100}%`,
                        padding: 2,
                        border: isFocused
                          ? '1.5px solid var(--accent-primary)'
                          : assignedId
                            ? '1px solid color-mix(in srgb, var(--accent-primary) 55%, var(--border-default))'
                            : '1px solid var(--border-default)',
                        backgroundColor: isFocused
                          ? 'var(--surface-tab-active)'
                          : assignedId
                            ? 'var(--badge-sky-bg)'
                            : 'var(--surface-sub)',
                        color: assignedId ? 'var(--text-primary)' : 'var(--text-dim)',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        overflow: 'hidden',
                        cursor: 'pointer',
                        fontSize: 9.5,
                        lineHeight: 1.15,
                      }}
                    >
                      <span className="ops-mono" style={{ fontWeight: 800, color: isFocused || assignedId ? 'var(--text-accent)' : 'var(--text-muted)' }}>
                        #{idx + 1}
                      </span>
                      {assignedLabel && (
                        <span
                          style={{
                            maxWidth: '100%',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                            fontWeight: 600,
                            fontSize: 8.5,
                          }}
                        >
                          {assignedLabel}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Slot assignment selectors */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: slotCount === 1 ? '1fr' : 'repeat(2, minmax(0, 1fr))',
                  gap: 8,
                  maxHeight: 240,
                  overflowY: 'auto',
                  paddingRight: 2,
                }}
              >
                {Array.from({ length: slotCount }, (_, idx) => (
                  <label
                    key={idx}
                    style={{
                      fontSize: 11,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 3,
                      color: focusedSlotIdx === idx ? 'var(--text-accent)' : undefined,
                      fontWeight: focusedSlotIdx === idx ? 700 : 600,
                    }}
                  >
                    {t('participants.advSlotLabel', { num: idx + 1 })}
                    <select
                      ref={(el) => {
                        slotSelectRefs.current[idx] = el;
                      }}
                      className="ops-select ops-select--sm"
                      value={personalLayout.cells?.[idx] || ''}
                      onFocus={() => setFocusedSlotIdx(idx)}
                      onBlur={() => setFocusedSlotIdx((cur) => (cur === idx ? null : cur))}
                      onChange={(e) => {
                        const val = e.target.value || null;
                        setLayoutDraft((prev) => {
                          const base = prev ?? basePersonalLayout;
                          const nextCells = Array.from({ length: slotCount }, (_, i) => base.cells?.[i] || null);
                          if (val) {
                            for (let j = 0; j < nextCells.length; j++) {
                              if (j !== idx && nextCells[j] === val) nextCells[j] = null;
                            }
                          }
                          nextCells[idx] = val;
                          return { ...base, cells: nextCells };
                        });
                      }}
                    >
                      <option value="">{t('participants.advSlotAuto')}</option>
                      {sortedParticipants.map((p) => {
                        const optionId = String(p.id);
                        const isSelf = optionId === pid;
                        if (isSelf && personalLayout.hideSelf) return null;
                        const existingSlot = slotIndexByPid.get(optionId);
                        const tags: string[] = [];
                        if (isSelf) tags.push(t('participants.advSelfTag'));
                        if (!p.online) tags.push(t('common.offline'));
                        if (existingSlot !== undefined && existingSlot !== idx) {
                          tags.push(t('participants.advInSlotTag', { num: existingSlot + 1 }));
                        }
                        return (
                          <option key={optionId} value={optionId}>
                            {p.name || optionId}{tags.length ? ` (${tags.join(' · ')})` : ''}
                          </option>
                        );
                      })}
                    </select>
                  </label>
                ))}
              </div>
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
            {hasPinnedPersonalSlot && (
              <button
                type="button"
                className="ops-btn ops-btn--sm"
                disabled={saving || loading}
                onClick={() =>
                  setLayoutDraft((prev) => ({
                    ...(prev ?? basePersonalLayout),
                    cells: Array.from({ length: slotCount }, () => null),
                  }))
                }
              >
                {t('participants.advResetSlotsBtn')}
              </button>
            )}
            <button type="button" className="ops-btn ops-btn--sm ops-btn--primary" disabled={saving || loading} onClick={savePersonalLayout}>
              <Save size={12} /> {t('participants.advSaveLayoutBtn')}
            </button>
          </div>
        </div>
      )}

      {/* TAB 3: INTERPRETER AUDIO CHANNELS */}
      {tab === 'audio' && (
        <div className="ops-panel" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ fontSize: 12, fontWeight: 700 }}>
            {t('participants.advAudioHeading')}
          </div>
          {!roomChannels.enabled && channelOptions.length === 0 && (
            <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
              {t('participants.advAudioEmptyHint')}
            </div>
          )}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <label style={{ fontSize: 11.5, display: 'flex', flexDirection: 'column', gap: 4 }}>
              {t('participants.advListenChannel')}
              <select
                className="ops-select"
                value={partAudio.listenChannel ?? ''}
                onChange={(e) => setAudioDraft((d) => ({ ...d, listenChannel: e.target.value || null }))}
              >
                <option value="">{t('participants.advFloorChannel')}</option>
                {channelOptions.map((ch) => (
                  <option key={ch.id} value={ch.id}>
                    {ch.name} ({ch.code || ch.id})
                  </option>
                ))}
              </select>
            </label>
            <label style={{ fontSize: 11.5, display: 'flex', flexDirection: 'column', gap: 4 }}>
              {t('participants.advSpeakChannel')}
              <select
                className="ops-select"
                value={partAudio.speakChannel ?? ''}
                onChange={(e) => setAudioDraft((d) => ({ ...d, speakChannel: e.target.value || null }))}
              >
                <option value="">{t('participants.advFloorChannel')}</option>
                {channelOptions.map((ch) => (
                  <option key={ch.id} value={ch.id}>
                    {ch.name} ({ch.code || ch.id})
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button type="button" className="ops-btn ops-btn--sm ops-btn--primary" disabled={saving || loading} onClick={savePartAudio}>
              <Save size={12} /> {t('participants.advSaveAudioBtn')}
            </button>
          </div>
        </div>
      )}
    </RmxModal>
  );
};
