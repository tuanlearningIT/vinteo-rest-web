// Advanced Vinteo 2.42.4 Participant Control Modal: Settings/Watermark/Titer/StatusBar/Snapshot, Personal Layout, Interpreter Audio Channels.
import { useCallback, useEffect, useMemo, useState, type FC } from 'react';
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
import { opsApi } from '@/services';
import {
  MOSAICS,
  type ConferenceAudioChannels,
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
  const [tab, setTab] = useState<ModalTab>('settings');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const personalAutoOption = useMemo(
    () => ({ code: 'auto', label: t('participants.advPersonalAutoLabel') }),
    [t]
  );

  // Settings tab (Vinteo 2.42.4 ParticipantSettings)
  const [settings, setSettings] = useState<ParticipantSettings>({
    txBandwidth: participant.stats?.txBitrate || 1024,
    rxBandwidth: participant.stats?.rxBitrate || 1024,
    txResolution: participant.stats?.txResolution || '1280x720',
    rxResolution: participant.stats?.rxResolution || '1280x720',
    txFPS: participant.stats?.txFPS || 30,
    rxFPS: participant.stats?.rxFPS || 30,
    inVolume: 100,
    outVolume: 100,
    watermark: participant.watermark || '',
  });
  const [watermarkText, setWatermarkText] = useState(participant.watermark || '');
  const [titerText, setTiterText] = useState(participant.name || participant.id);
  const [titerDuration, setTiterDuration] = useState(5);
  const [statusBarText, setStatusBarText] = useState('');
  const [snapDir, setSnapDir] = useState<'in' | 'out'>('in');
  const [snapNonce, setSnapNonce] = useState(() => Date.now());

  // Personal Layout tab (Vinteo 2.42.4 PersonalLayoutConfig)
  const [personalLayout, setPersonalLayout] = useState<PersonalLayoutConfig>({
    layout: 'auto',
    mosaic: 'auto',
    cells: [],
    hideSelf: false,
  });

  // Audio Channels tab (Vinteo 2.42.4 ParticipantAudioChannels)
  const [roomChannels, setRoomChannels] = useState<ConferenceAudioChannels>({ enabled: false, channels: [] });
  const [partAudio, setPartAudio] = useState<ParticipantAudioChannels>({
    listenChannel: '',
    speakChannel: '',
  });

  const pid = String(participant.id);

  const loadSettingsTab = useCallback(async () => {
    setLoading(true);
    try {
      const s = await opsApi.getParticipantSettings(mcuId, confId, pid);
      if (s && typeof s === 'object') {
        setSettings((prev) => ({ ...prev, ...s }));
        if (typeof s.watermark === 'string') setWatermarkText(s.watermark);
      }
    } catch (err) {
      say(t('participants.advLoadSettingsErr', { err: getErrorMessage(err) }), 'warn');
    } finally {
      setLoading(false);
    }
  }, [mcuId, confId, pid, say, t]);

  const loadLayoutTab = useCallback(async () => {
    setLoading(true);
    try {
      const l = await opsApi.getPersonalLayout(mcuId, confId, pid);
      if (l && typeof l === 'object') {
        const code = l.layout || l.mosaic || 'auto';
        setPersonalLayout({
          layout: code,
          mosaic: code,
          cells: Array.isArray(l.cells) ? l.cells : Array.isArray(l.positions) ? l.positions : [],
          hideSelf: !!l.hideSelf,
        });
      }
    } catch (err) {
      say(t('participants.advLoadLayoutErr', { err: getErrorMessage(err) }), 'warn');
    } finally {
      setLoading(false);
    }
  }, [mcuId, confId, pid, say, t]);

  const loadAudioTab = useCallback(async () => {
    setLoading(true);
    try {
      const [roomCh, partCh] = await Promise.all([
        opsApi.getAudioChannels(mcuId, confId).catch(() => ({ enabled: false, channels: [] })),
        opsApi.getParticipantAudioChannels(mcuId, confId, pid),
      ]);
      if (roomCh) setRoomChannels(roomCh);
      if (partCh && typeof partCh === 'object') {
        setPartAudio((prev) => ({ ...prev, ...partCh }));
      }
    } catch (err) {
      say(t('participants.advLoadAudioErr', { err: getErrorMessage(err) }), 'warn');
    } finally {
      setLoading(false);
    }
  }, [mcuId, confId, pid, say, t]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      if (tab === 'settings') void loadSettingsTab();
      else if (tab === 'layout') void loadLayoutTab();
      else void loadAudioTab();
    }, 0);
    return () => window.clearTimeout(t);
  }, [tab, loadSettingsTab, loadLayoutTab, loadAudioTab]);

  const activeLayoutCode = personalLayout.layout || personalLayout.mosaic || 'auto';
  const selectedMosaicMeta = useMemo(
    () => (activeLayoutCode && MOSAICS[activeLayoutCode] ? MOSAICS[activeLayoutCode] : null),
    [activeLayoutCode]
  );
  const slotCount = selectedMosaicMeta && !selectedMosaicMeta.auto ? selectedMosaicMeta.cells.length : 0;

  const snapUrl = `${opsApi.participantSnapshotUrl(mcuId, confId, pid, snapDir)}&t=${snapNonce}`;

  const saveSettings = async () => {
    setSaving(true);
    try {
      const updated = await opsApi.updateParticipantSettings(mcuId, confId, pid, settings);
      if (updated) setSettings((prev) => ({ ...prev, ...updated }));
      say(t('participants.advSettingsSaved', { name: participant.name || pid }), 'info');
    } catch (err) {
      say(t('participants.advSettingsErr', { err: getErrorMessage(err) }), 'error');
    } finally {
      setSaving(false);
    }
  };

  const saveWatermark = async () => {
    setSaving(true);
    try {
      await opsApi.updateParticipantWatermark(mcuId, confId, pid, watermarkText.trim());
      say(t('participants.advWatermarkSaved', { name: participant.name || pid }), 'info');
    } catch (err) {
      say(t('participants.advWatermarkErr', { err: getErrorMessage(err) }), 'error');
    } finally {
      setSaving(false);
    }
  };

  const triggerTiter = async () => {
    setSaving(true);
    try {
      await opsApi.showTiter(mcuId, confId, pid, {
        text: titerText.trim() || participant.name || pid,
        duration: Math.max(1, Math.min(120, Number(titerDuration) || 5)),
      });
      say(t('participants.advTiterSaved', { name: participant.name || pid }), 'info');
    } catch (err) {
      say(t('participants.advTiterErr', { err: getErrorMessage(err) }), 'error');
    } finally {
      setSaving(false);
    }
  };

  const triggerStatusBar = async () => {
    setSaving(true);
    try {
      await opsApi.showStatusBar(mcuId, confId, pid, {
        text: statusBarText.trim() || undefined,
        show: true,
      });
      say(t('participants.advStatusBarSaved', { name: participant.name || pid }), 'info');
    } catch (err) {
      say(t('participants.advStatusBarErr', { err: getErrorMessage(err) }), 'error');
    } finally {
      setSaving(false);
    }
  };

  const savePersonalLayout = async () => {
    setSaving(true);
    try {
      const normalizedCells = slotCount
        ? Array.from({ length: slotCount }, (_, i) => personalLayout.cells?.[i] || null)
        : [];
      const saved = await opsApi.setPersonalLayout(mcuId, confId, pid, {
        layout: activeLayoutCode,
        mosaic: activeLayoutCode,
        cells: normalizedCells,
        hideSelf: !!personalLayout.hideSelf,
      });
      if (saved) {
        const nextCode = saved.layout || saved.mosaic || activeLayoutCode;
        setPersonalLayout({
          layout: nextCode,
          mosaic: nextCode,
          cells: Array.isArray(saved.cells) ? saved.cells : normalizedCells,
          hideSelf: !!saved.hideSelf,
        });
      }
      say(t('participants.advLayoutSaved', { name: participant.name || pid }), 'info');
    } catch (err) {
      say(t('participants.advLayoutErr', { err: getErrorMessage(err) }), 'error');
    } finally {
      setSaving(false);
    }
  };

  const savePartAudio = async () => {
    setSaving(true);
    try {
      const saved = await opsApi.updateParticipantAudioChannels(mcuId, confId, pid, {
        listenChannel: partAudio.listenChannel || null,
        speakChannel: partAudio.speakChannel || null,
      });
      if (saved) setPartAudio((prev) => ({ ...prev, ...saved }));
      say(t('participants.advAudioSaved', { name: participant.name || pid }), 'info');
    } catch (err) {
      say(t('participants.advAudioErr', { err: getErrorMessage(err) }), 'error');
    } finally {
      setSaving(false);
    }
  };

  const channelOptions =
    (partAudio.availableChannels?.length ? partAudio.availableChannels : roomChannels.channels) || [];

  return (
    <RmxModal
      title={
        <>
          <SlidersHorizontal size={14} color="var(--text-accent)" />
          {t('participants.advancedModalTitle', { name: participant.name || pid })}
        </>
      }
      ariaLabel={t('participants.advancedModalAria', { name: participant.name || pid })}
      width={680}
      closeOnBackdrop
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
          <SlidersHorizontal size={12} /> {t('participants.advTabSettings')}
        </button>
        <button
          type="button"
          className={`ops-workbench-tab${tab === 'layout' ? ' ops-workbench-tab--active' : ''}`}
          onClick={() => setTab('layout')}
        >
          <LayoutGrid size={12} /> {t('participants.advTabLayout')}
        </button>
        <button
          type="button"
          className={`ops-workbench-tab${tab === 'audio' ? ' ops-workbench-tab--active' : ''}`}
          onClick={() => setTab('audio')}
        >
          <Headphones size={12} /> {t('participants.advTabAudio')}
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
                    onChange={(e) => setSettings((s) => ({ ...s, txResolution: e.target.value }))}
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
                    onChange={(e) => setSettings((s) => ({ ...s, rxResolution: e.target.value }))}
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
                    onChange={(e) => setSettings((s) => ({ ...s, txBandwidth: Number(e.target.value) || 1024 }))}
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
                    onChange={(e) => setSettings((s) => ({ ...s, rxBandwidth: Number(e.target.value) || 1024 }))}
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
                    onChange={(e) => setSettings((s) => ({ ...s, txFPS: Number(e.target.value) || 30 }))}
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
                      onChange={(e) => setSettings((s) => ({ ...s, inVolume: Number(e.target.value) }))}
                      title={t('participants.advInVolTitle')}
                    />
                    <input
                      className="ops-input"
                      style={{ width: '50%' }}
                      type="number"
                      min={0}
                      max={200}
                      value={settings.outVolume ?? 100}
                      onChange={(e) => setSettings((s) => ({ ...s, outVolume: Number(e.target.value) }))}
                      title={t('participants.advOutVolTitle')}
                    />
                  </div>
                </label>
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 2 }}>
                <button type="button" className="ops-btn ops-btn--sm ops-btn--primary" disabled={saving} onClick={saveSettings}>
                  <Save size={12} /> {t('participants.advSaveConfig')}
                </button>
                <button
                  type="button"
                  className={`ops-btn ops-btn--sm ${participant.hidden ? 'ops-btn--emerald-soft' : ''}`}
                  disabled={saving || !participant.online}
                  onClick={() => void onAction(participant.hidden ? 'show' : 'hide', [pid], !participant.hidden)}
                >
                  {participant.hidden ? <Eye size={12} /> : <EyeOff size={12} />}
                  {participant.hidden ? t('participants.advShowInLayout') : t('participants.advHideFromLayout')}
                </button>
              </div>
            </div>

            {/* Right: Snapshot + Watermark */}
            <div className="ops-panel" style={{ padding: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                <span style={{ fontSize: 12, fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <Camera size={12} color="var(--text-accent)" /> {t('participants.advSnapshotHeading')}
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
                    <RefreshCw size={11} />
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
                  onChange={(e) => setWatermarkText(e.target.value)}
                  placeholder={t('participants.advWatermarkPlaceholder')}
                />
                <button type="button" className="ops-btn ops-btn--xs ops-btn--primary" disabled={saving} onClick={saveWatermark}>
                  {t('participants.advWatermarkBtn')}
                </button>
              </div>
            </div>
          </div>

          {/* Titer & Status Bar */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div className="ops-panel" style={{ padding: 10, display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ fontSize: 12, fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <Type size={12} color="var(--text-accent)" /> {t('participants.advTiterHeading')}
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
                <MessageSquare size={12} color="var(--text-accent)" /> {t('participants.advStatusBarHeading')}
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
                  onSelect={(code) =>
                    setPersonalLayout((prev) => ({ ...prev, layout: code, mosaic: code }))
                  }
                  fullWidth
                  size="sm"
                  headerTitle={t('participants.advPersonalLayoutHeader')}
                  autoOption={personalAutoOption}
                  excludeAutoMosaics
                />
              </div>
            </div>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
              <input
                type="checkbox"
                checked={!!personalLayout.hideSelf}
                onChange={(e) => setPersonalLayout((prev) => ({ ...prev, hideSelf: e.target.checked }))}
              />
              {t('participants.advHideSelfLabel')}
            </label>
          </div>

          {slotCount > 0 && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: 8 }}>
              {Array.from({ length: slotCount }, (_, idx) => (
                <label key={idx} style={{ fontSize: 11, display: 'flex', flexDirection: 'column', gap: 3 }}>
                  {t('participants.advSlotLabel', { num: idx + 1 })}
                  <select
                    className="ops-select"
                    value={personalLayout.cells?.[idx] || ''}
                    onChange={(e) => {
                      const val = e.target.value || null;
                      setPersonalLayout((prev) => {
                        const nextCells = Array.from({ length: slotCount }, (_, i) => prev.cells?.[i] || null);
                        nextCells[idx] = val;
                        return { ...prev, cells: nextCells };
                      });
                    }}
                  >
                    <option value="">{t('participants.advSlotAuto')}</option>
                    {participants.slice(0, 120).map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name || p.id} {p.online ? '' : `(${t('common.offline')})`}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
            <button type="button" className="ops-btn ops-btn--sm ops-btn--primary" disabled={saving} onClick={savePersonalLayout}>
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
                onChange={(e) => setPartAudio((prev) => ({ ...prev, listenChannel: e.target.value || null }))}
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
                onChange={(e) => setPartAudio((prev) => ({ ...prev, speakChannel: e.target.value || null }))}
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
            <button type="button" className="ops-btn ops-btn--sm ops-btn--primary" disabled={saving} onClick={savePartAudio}>
              <Save size={12} /> {t('participants.advSaveAudioBtn')}
            </button>
          </div>
        </div>
      )}
    </RmxModal>
  );
};
