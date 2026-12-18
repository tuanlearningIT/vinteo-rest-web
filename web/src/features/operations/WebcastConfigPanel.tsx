import { useCallback, useEffect, useMemo, useState, type FC } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  Check,
  Copy,
  Eye,
  EyeOff,
  Loader2,
  Radio,
  RefreshCw,
  Save,
  Square,
  Users,
  X,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { opsApi } from '@/services';
import {
  BANDWIDTH_KBPS_OPTIONS,
  MOSAIC_LIST,
  type ConferenceSummary,
  type ParticipantInfo,
  type WebcastConfig,
  type WebcastParticipationRequest,
  type WebcastStreamInfo,
} from '@/types/vinteo';
import { formatDuration, getErrorMessage } from '@/utils/formatters';

export interface WebcastConfigPanelProps {
  mcuId: string;
  conf: ConferenceSummary;
  parts: ParticipantInfo[];
  pendingToggle?: boolean;
  onToggleWebcast?: (on: boolean) => Promise<void> | void;
  say?: (msg: string, level?: 'info' | 'warn' | 'error') => void;
}

const STREAM_RESOLUTIONS = ['1920x1080', '1280x720', '960x540', '640x360'];
const MANUAL_FORMATS = ['flv', 'mpegts', 'mp4'];
const MANUAL_URL_RE = /^(rtmps?|rtsp|udp|https?):\/\//i;

function mergeOptions(base: readonly string[], current?: string): string[] {
  const cur = current?.trim();
  if (cur && !base.includes(cur)) return [cur, ...base];
  return [...base];
}

function mergeBwOptions(current?: number): number[] {
  const base = [...BANDWIDTH_KBPS_OPTIONS] as number[];
  if (typeof current === 'number' && current > 0 && !base.includes(current)) {
    return [current, ...base].sort((a, b) => a - b);
  }
  return base;
}

export const WebcastConfigPanel: FC<WebcastConfigPanelProps> = ({
  mcuId,
  conf,
  parts,
  pendingToggle = false,
  onToggleWebcast,
  say,
}) => {
  const { t } = useTranslation();
  const confId = String(conf.id);

  const [cfg, setCfg] = useState<WebcastConfig>({
    mosaic: '-1',
    hls: true,
    resolution: '1280x720',
    bandwidth: 2048,
    hlsAbs: false,
    hlsTime: 4,
    hlsListSize: 5,
    youtube: false,
    youtubeResolution: '1280x720',
    youtubeBandwidth: 2048,
    youtubeIP: '',
    youtubeKey: '',
    manual: false,
    manualResolution: '1280x720',
    manualBandwidth: 2048,
    manualFormat: 'flv',
    manualUrl: '',
    chat: true,
    cleaningChat: false,
  });
  const [passwordDraft, setPasswordDraft] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showYoutubeKey, setShowYoutubeKey] = useState(false);

  const [stream, setStream] = useState<WebcastStreamInfo | null>(null);
  const [requests, setRequests] = useState<WebcastParticipationRequest[]>([]);
  const [moveTarget, setMoveTarget] = useState('');
  const [busyReq, setBusyReq] = useState<string | null>(null);
  const [movingPart, setMovingPart] = useState(false);

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedField, setCopiedField] = useState<'watch' | 'hls' | null>(null);

  const loadAll = useCallback(async () => {
    if (!mcuId || !confId) return;
    setLoading(true);
    setError(null);
    try {
      const [cfgRes, streamRes, reqRes] = await Promise.allSettled([
        opsApi.getWebcastConfig(mcuId, confId),
        opsApi.getWebcastStream(mcuId, confId),
        opsApi.listWebcastRequests(mcuId, confId),
      ]);

      if (cfgRes.status === 'fulfilled' && cfgRes.value) {
        const d = cfgRes.value;
        setCfg({
          conference: d.conference,
          token: d.token,
          mosaic: d.mosaic != null ? String(d.mosaic) : '-1',
          hls: d.hls ?? true,
          resolution: d.resolution || '1280x720',
          bandwidth: typeof d.bandwidth === 'number' && d.bandwidth > 0 ? d.bandwidth : 2048,
          hlsAbs: Boolean(d.hlsAbs),
          hlsTime: typeof d.hlsTime === 'number' && d.hlsTime >= 2 && d.hlsTime <= 16 ? d.hlsTime : 4,
          hlsListSize:
            typeof d.hlsListSize === 'number' && d.hlsListSize >= 2 && d.hlsListSize <= 16 ? d.hlsListSize : 5,
          youtube: Boolean(d.youtube),
          youtubeResolution: d.youtubeResolution || '1280x720',
          youtubeBandwidth:
            typeof d.youtubeBandwidth === 'number' && d.youtubeBandwidth > 0 ? d.youtubeBandwidth : 2048,
          youtubeIP: d.youtubeIP || '',
          youtubeKey: d.youtubeKey || '',
          manual: Boolean(d.manual),
          manualResolution: d.manualResolution || '1280x720',
          manualBandwidth:
            typeof d.manualBandwidth === 'number' && d.manualBandwidth > 0 ? d.manualBandwidth : 2048,
          manualFormat: d.manualFormat || 'flv',
          manualUrl: d.manualUrl || '',
          chat: d.chat ?? true,
          cleaningChat: Boolean(d.cleaningChat),
        });
        setPasswordDraft('');
      } else if (cfgRes.status === 'rejected') {
        setError(getErrorMessage(cfgRes.reason, t('operations.webcast.loadError')));
      }

      if (streamRes.status === 'fulfilled' && streamRes.value) {
        setStream(streamRes.value);
      } else {
        setStream(null);
      }

      if (reqRes.status === 'fulfilled' && Array.isArray(reqRes.value)) {
        setRequests(reqRes.value);
      }
    } finally {
      setLoading(false);
    }
  }, [mcuId, confId, t]);

  useEffect(() => {
    let cancelled = false;
    if (!mcuId || !confId) return;
    const timer = window.setTimeout(() => {
      if (!cancelled) void loadAll();
    }, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [mcuId, confId, conf.webcast, loadAll]);

  const isWebcast = Boolean(conf.webcast);
  const noChannelEnabled = !cfg.hls && !cfg.youtube && !cfg.manual;

  const hlsResOptions = useMemo(() => mergeOptions(STREAM_RESOLUTIONS, cfg.resolution), [cfg.resolution]);
  const ytResOptions = useMemo(() => mergeOptions(STREAM_RESOLUTIONS, cfg.youtubeResolution), [cfg.youtubeResolution]);
  const manualResOptions = useMemo(() => mergeOptions(STREAM_RESOLUTIONS, cfg.manualResolution), [cfg.manualResolution]);
  const hlsBwOptions = useMemo(() => mergeBwOptions(cfg.bandwidth), [cfg.bandwidth]);
  const ytBwOptions = useMemo(() => mergeBwOptions(cfg.youtubeBandwidth), [cfg.youtubeBandwidth]);
  const manualBwOptions = useMemo(() => mergeBwOptions(cfg.manualBandwidth), [cfg.manualBandwidth]);
  const manualFmtOptions = useMemo(() => mergeOptions(MANUAL_FORMATS, cfg.manualFormat), [cfg.manualFormat]);

  const movableParts = useMemo(
    () => parts.filter((p) => p.online && !p.viewWebcast),
    [parts]
  );

  const copyText = async (val: string, field: 'watch' | 'hls') => {
    try {
      await navigator.clipboard.writeText(val);
      setCopiedField(field);
      say?.(t('common.copied'));
      window.setTimeout(() => setCopiedField((cur) => (cur === field ? null : cur)), 1800);
    } catch {
      say?.(t('common.unknownError'), 'warn');
    }
  };

  const handleSave = async () => {
    if (!mcuId || !confId || saving) return;
    setError(null);

    // Client-side validation matching Vinteo 2.42.4 Webcast schema rules
    const hlsTime = Number(cfg.hlsTime);
    if (!Number.isInteger(hlsTime) || hlsTime < 2 || hlsTime > 16) {
      setError(t('operations.webcast.errHlsTimeRange'));
      return;
    }
    const hlsListSize = Number(cfg.hlsListSize);
    if (!Number.isInteger(hlsListSize) || hlsListSize < 2 || hlsListSize > 16) {
      setError(t('operations.webcast.errHlsListRange'));
      return;
    }

    const trimmedPw = passwordDraft.trim();
    if (trimmedPw && (trimmedPw.length < 4 || trimmedPw.length > 32)) {
      setError(t('operations.webcast.errPasswordLen'));
      return;
    }

    const ytKey = (cfg.youtubeKey || '').trim();
    if (cfg.youtube && (ytKey.length < 16 || ytKey.length > 32)) {
      setError(t('operations.webcast.errYoutubeKeyLen'));
      return;
    }
    if (!cfg.youtube && ytKey && (ytKey.length < 16 || ytKey.length > 32)) {
      setError(t('operations.webcast.errYoutubeKeyLen'));
      return;
    }

    const manualUrl = (cfg.manualUrl || '').trim();
    if (cfg.manual && !MANUAL_URL_RE.test(manualUrl)) {
      setError(t('operations.webcast.errManualUrl'));
      return;
    }
    if (!cfg.manual && manualUrl && !MANUAL_URL_RE.test(manualUrl)) {
      setError(t('operations.webcast.errManualUrl'));
      return;
    }

    // Build clean Vinteo 2.42.4 PATCH payload (never send read-only conference/token or empty secrets)
    const patch: Partial<WebcastConfig> = {
      mosaic: cfg.mosaic ?? '-1',
      hls: Boolean(cfg.hls),
      resolution: cfg.resolution || '1280x720',
      bandwidth: Number(cfg.bandwidth) || 2048,
      hlsAbs: Boolean(cfg.hlsAbs),
      hlsTime,
      hlsListSize,
      youtube: Boolean(cfg.youtube),
      youtubeResolution: cfg.youtubeResolution || '1280x720',
      youtubeBandwidth: Number(cfg.youtubeBandwidth) || 2048,
      youtubeIP: (cfg.youtubeIP || '').trim(),
      manual: Boolean(cfg.manual),
      manualResolution: cfg.manualResolution || '1280x720',
      manualBandwidth: Number(cfg.manualBandwidth) || 2048,
      manualFormat: cfg.manualFormat || 'flv',
      chat: Boolean(cfg.chat),
      cleaningChat: Boolean(cfg.cleaningChat),
    };
    if (ytKey) patch.youtubeKey = ytKey;
    if (manualUrl) patch.manualUrl = manualUrl;
    if (trimmedPw) patch.password = trimmedPw;

    setSaving(true);
    try {
      const saved = await opsApi.updateWebcastConfig(mcuId, confId, patch);
      if (saved && typeof saved === 'object') {
        setCfg((prev) => ({
          ...prev,
          ...saved,
          mosaic: saved.mosaic != null ? String(saved.mosaic) : prev.mosaic,
        }));
      }
      setPasswordDraft('');
      say?.(t('operations.webcast.savedToast'));
      const freshStream = await opsApi.getWebcastStream(mcuId, confId).catch(() => null);
      if (freshStream) setStream(freshStream);
    } catch (err) {
      const msg = getErrorMessage(err, t('operations.webcast.saveError'));
      setError(msg);
      say?.(msg, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleAcceptRequest = async (account: string) => {
    if (!mcuId || !confId) return;
    setBusyReq(account);
    try {
      await opsApi.acceptWebcastRequest(mcuId, confId, account);
      say?.(t('operations.webcast.acceptedToast', { account }));
      await loadAll();
    } catch (err) {
      say?.(getErrorMessage(err, t('operations.webcast.requestActionError')), 'error');
    } finally {
      setBusyReq(null);
    }
  };

  const handleRejectRequest = async (account: string) => {
    if (!mcuId || !confId) return;
    setBusyReq(account);
    try {
      await opsApi.rejectWebcastRequest(mcuId, confId, account);
      say?.(t('operations.webcast.rejectedToast', { account }));
      await loadAll();
    } catch (err) {
      say?.(getErrorMessage(err, t('operations.webcast.requestActionError')), 'error');
    } finally {
      setBusyReq(null);
    }
  };

  const handleMoveToWebcast = async () => {
    if (!mcuId || !confId || !moveTarget || movingPart) return;
    setMovingPart(true);
    try {
      await opsApi.moveWebcastRequest(mcuId, confId, moveTarget);
      say?.(t('operations.webcast.movedToast', { account: moveTarget }));
      setMoveTarget('');
      await loadAll();
    } catch (err) {
      say?.(getErrorMessage(err, t('operations.webcast.moveError')), 'error');
    } finally {
      setMovingPart(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {/* Top Status & Toggle Bar */}
      <div
        className="ops-subpanel"
        style={{
          padding: '8px 10px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', minWidth: 0 }}>
          <Radio size={14} color={isWebcast ? 'var(--status-warning-end)' : 'var(--text-accent)'} />
          <span style={{ fontWeight: 700, fontSize: 12 }}>{t('operations.webcast.title')}</span>
          {isWebcast ? (
            <span className="ops-badge ops-badge--amber">{t('operations.webcast.statusLive')}</span>
          ) : (
            <span className="ops-badge">{t('operations.webcast.statusIdle')}</span>
          )}
          {isWebcast && stream && (
            <span className="ops-mono" style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
              {t('operations.webcast.viewersCount', { count: stream.online ?? 0 })}
              {typeof stream.duration === 'number' && stream.duration > 0
                ? ` · ${formatDuration(stream.duration)}`
                : ''}
            </span>
          )}
          {!conf.active && (
            <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
              {t('operations.webcast.inactiveHint')}
            </span>
          )}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button
            type="button"
            className="ops-btn ops-btn--xs"
            disabled={loading}
            onClick={() => void loadAll()}
            title={t('common.refresh')}
          >
            <RefreshCw size={11} className={loading ? 'ops-spin' : undefined} />
          </button>
          {onToggleWebcast && (
            <button
              type="button"
              className={`ops-btn ops-btn--xs ${isWebcast ? 'ops-btn--amber-tint' : 'ops-btn--sky-soft'}`}
              disabled={!conf.active || pendingToggle}
              title={!conf.active ? t('operations.webcast.inactiveHint') : undefined}
              onClick={() => void onToggleWebcast(!isWebcast)}
            >
              {pendingToggle ? (
                <Loader2 size={11} className="ops-spin" />
              ) : isWebcast ? (
                <Square size={10} fill="currentColor" />
              ) : (
                <Radio size={11} />
              )}
              <span>{isWebcast ? t('operations.webcast.stopBtn') : t('operations.webcast.startBtn')}</span>
            </button>
          )}
        </div>
      </div>

      {noChannelEnabled && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            padding: '6px 10px',
            fontSize: 11.5,
            backgroundColor: 'var(--badge-amber-bg)',
            border: '1px solid var(--badge-amber-border)',
            color: 'var(--badge-amber-text)',
          }}
        >
          <AlertTriangle size={13} style={{ flexShrink: 0 }} />
          <span>{t('operations.webcast.noChannelWarn')}</span>
        </div>
      )}

      {error && <div className="ops-error-box">{error}</div>}

      {/* Live Stream Links (Watch URL & HLS m3u8) */}
      {(stream?.watchUrl || stream?.hlsUrl || cfg.token) && (
        <div className="ops-subpanel" style={{ padding: 10, display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <span style={{ fontWeight: 700, fontSize: 12 }}>{t('operations.webcast.streamLinksTitle')}</span>
            {(stream?.token || cfg.token) && (
              <span className="ops-mono" style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
                Token: {stream?.token || cfg.token}
              </span>
            )}
          </div>
          {stream?.watchUrl && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11.5 }}>
              <span style={{ width: 92, flexShrink: 0, color: 'var(--text-secondary)' }}>
                {t('operations.webcast.watchUrlLabel')}
              </span>
              <input className="ops-input ops-input--sm ops-mono" style={{ flex: 1, minWidth: 0 }} readOnly value={stream.watchUrl} />
              <button
                type="button"
                className="ops-btn ops-btn--xs"
                onClick={() => void copyText(stream.watchUrl!, 'watch')}
              >
                {copiedField === 'watch' ? <Check size={11} /> : <Copy size={11} />}
                <span>{copiedField === 'watch' ? t('common.copied') : t('common.copy')}</span>
              </button>
            </div>
          )}
          {stream?.hlsUrl && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11.5 }}>
              <span style={{ width: 92, flexShrink: 0, color: 'var(--text-secondary)' }}>
                {t('operations.webcast.hlsUrlLabel')}
              </span>
              <input className="ops-input ops-input--sm ops-mono" style={{ flex: 1, minWidth: 0 }} readOnly value={stream.hlsUrl} />
              <button
                type="button"
                className="ops-btn ops-btn--xs"
                onClick={() => void copyText(stream.hlsUrl!, 'hls')}
              >
                {copiedField === 'hls' ? <Check size={11} /> : <Copy size={11} />}
                <span>{copiedField === 'hls' ? t('common.copied') : t('common.copy')}</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Main Vinteo 2.42.4 Webcast Settings Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: 8 }}>
        {/* General & HLS */}
        <div className="ops-subpanel" style={{ padding: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ fontWeight: 700, fontSize: 12 }}>{t('operations.webcast.generalHlsHeading')}</div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, fontSize: 11.5 }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
              <span style={{ color: 'var(--text-secondary)' }}>{t('operations.webcast.mosaicLabel')}</span>
              <select
                className="ops-select ops-select--sm"
                value={cfg.mosaic ?? '-1'}
                onChange={(e) => setCfg((c) => ({ ...c, mosaic: e.target.value }))}
              >
                <option value="-1">{t('operations.webcast.mosaicFollowRoom')}</option>
                {MOSAIC_LIST.map((m) => (
                  <option key={m.code} value={m.code}>
                    {m.label} ({m.code})
                  </option>
                ))}
              </select>
            </label>

            <label style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
              <span style={{ color: 'var(--text-secondary)' }}>{t('operations.webcast.passwordLabel')}</span>
              <div style={{ display: 'flex', gap: 4 }}>
                <input
                  className="ops-input ops-input--sm"
                  style={{ flex: 1, minWidth: 0 }}
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  placeholder={t('operations.webcast.passwordPlaceholder')}
                  value={passwordDraft}
                  onChange={(e) => setPasswordDraft(e.target.value)}
                />
                <button
                  type="button"
                  className="ops-btn ops-btn--xs"
                  onClick={() => setShowPassword((v) => !v)}
                  title={showPassword ? t('auth.hidePassword') : t('auth.showPassword')}
                >
                  {showPassword ? <EyeOff size={11} /> : <Eye size={11} />}
                </button>
              </div>
            </label>
          </div>

          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', fontSize: 11.5 }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={Boolean(cfg.chat)}
                onChange={(e) => setCfg((c) => ({ ...c, chat: e.target.checked }))}
              />
              <span>{t('operations.webcast.chatLabel')}</span>
            </label>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={Boolean(cfg.cleaningChat)}
                onChange={(e) => setCfg((c) => ({ ...c, cleaningChat: e.target.checked }))}
              />
              <span>{t('operations.webcast.cleaningChatLabel')}</span>
            </label>
          </div>

          <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: 8, display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontWeight: 700, fontSize: 11.5, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={Boolean(cfg.hls)}
                  onChange={(e) => setCfg((c) => ({ ...c, hls: e.target.checked }))}
                />
                <span>{t('operations.webcast.hlsEnableLabel')}</span>
              </label>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  disabled={!cfg.hls}
                  checked={Boolean(cfg.hlsAbs)}
                  onChange={(e) => setCfg((c) => ({ ...c, hlsAbs: e.target.checked }))}
                />
                <span>{t('operations.webcast.hlsAbsLabel')}</span>
              </label>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, fontSize: 11 }}>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                <span style={{ color: 'var(--text-secondary)' }}>{t('operations.webcast.resolutionLabel')}</span>
                <select
                  className="ops-select ops-select--sm"
                  disabled={!cfg.hls}
                  value={cfg.resolution || '1280x720'}
                  onChange={(e) => setCfg((c) => ({ ...c, resolution: e.target.value }))}
                >
                  {hlsResOptions.map((r) => <option key={r} value={r}>{r}</option>)}
                </select>
              </label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                <span style={{ color: 'var(--text-secondary)' }}>{t('operations.webcast.bandwidthLabel')}</span>
                <select
                  className="ops-select ops-select--sm"
                  disabled={!cfg.hls}
                  value={cfg.bandwidth ?? 2048}
                  onChange={(e) => setCfg((c) => ({ ...c, bandwidth: Number(e.target.value) }))}
                >
                  {hlsBwOptions.map((bw) => <option key={bw} value={bw}>{bw} kbps</option>)}
                </select>
              </label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                <span style={{ color: 'var(--text-secondary)' }}>{t('operations.webcast.hlsTimeLabel')}</span>
                <input
                  className="ops-input ops-input--sm ops-mono"
                  type="number"
                  min={2}
                  max={16}
                  disabled={!cfg.hls}
                  value={cfg.hlsTime ?? 4}
                  onChange={(e) => setCfg((c) => ({ ...c, hlsTime: Number(e.target.value) }))}
                />
              </label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                <span style={{ color: 'var(--text-secondary)' }}>{t('operations.webcast.hlsListSizeLabel')}</span>
                <input
                  className="ops-input ops-input--sm ops-mono"
                  type="number"
                  min={2}
                  max={16}
                  disabled={!cfg.hls}
                  value={cfg.hlsListSize ?? 5}
                  onChange={(e) => setCfg((c) => ({ ...c, hlsListSize: Number(e.target.value) }))}
                />
              </label>
            </div>
          </div>
        </div>

        {/* YouTube & Manual RTMP/RTSP */}
        <div className="ops-subpanel" style={{ padding: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
          {/* YouTube */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontWeight: 700, fontSize: 12, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={Boolean(cfg.youtube)}
                onChange={(e) => setCfg((c) => ({ ...c, youtube: e.target.checked }))}
              />
              <span>{t('operations.webcast.youtubeEnableLabel')}</span>
            </label>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, fontSize: 11 }}>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                <span style={{ color: 'var(--text-secondary)' }}>{t('operations.webcast.resolutionLabel')}</span>
                <select
                  className="ops-select ops-select--sm"
                  disabled={!cfg.youtube}
                  value={cfg.youtubeResolution || '1280x720'}
                  onChange={(e) => setCfg((c) => ({ ...c, youtubeResolution: e.target.value }))}
                >
                  {ytResOptions.map((r) => <option key={r} value={r}>{r}</option>)}
                </select>
              </label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                <span style={{ color: 'var(--text-secondary)' }}>{t('operations.webcast.bandwidthLabel')}</span>
                <select
                  className="ops-select ops-select--sm"
                  disabled={!cfg.youtube}
                  value={cfg.youtubeBandwidth ?? 2048}
                  onChange={(e) => setCfg((c) => ({ ...c, youtubeBandwidth: Number(e.target.value) }))}
                >
                  {ytBwOptions.map((bw) => <option key={bw} value={bw}>{bw} kbps</option>)}
                </select>
              </label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                <span style={{ color: 'var(--text-secondary)' }}>{t('operations.webcast.youtubeIpLabel')}</span>
                <input
                  className="ops-input ops-input--sm ops-mono"
                  disabled={!cfg.youtube}
                  placeholder="a.rtmp.youtube.com"
                  value={cfg.youtubeIP || ''}
                  onChange={(e) => setCfg((c) => ({ ...c, youtubeIP: e.target.value }))}
                />
              </label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                <span style={{ color: 'var(--text-secondary)' }}>{t('operations.webcast.youtubeKeyLabel')}</span>
                <div style={{ display: 'flex', gap: 4 }}>
                  <input
                    className="ops-input ops-input--sm ops-mono"
                    style={{ flex: 1, minWidth: 0 }}
                    type={showYoutubeKey ? 'text' : 'password'}
                    autoComplete="off"
                    disabled={!cfg.youtube}
                    placeholder="xxxx-xxxx-xxxx-xxxx"
                    value={cfg.youtubeKey || ''}
                    onChange={(e) => setCfg((c) => ({ ...c, youtubeKey: e.target.value }))}
                  />
                  <button
                    type="button"
                    className="ops-btn ops-btn--xs"
                    disabled={!cfg.youtube}
                    onClick={() => setShowYoutubeKey((v) => !v)}
                  >
                    {showYoutubeKey ? <EyeOff size={11} /> : <Eye size={11} />}
                  </button>
                </div>
              </label>
            </div>
          </div>

          {/* Manual RTMP / RTSP */}
          <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: 8, display: 'flex', flexDirection: 'column', gap: 6 }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontWeight: 700, fontSize: 12, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={Boolean(cfg.manual)}
                onChange={(e) => setCfg((c) => ({ ...c, manual: e.target.checked }))}
              />
              <span>{t('operations.webcast.manualEnableLabel')}</span>
            </label>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 6, fontSize: 11 }}>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                <span style={{ color: 'var(--text-secondary)' }}>{t('operations.webcast.resolutionLabel')}</span>
                <select
                  className="ops-select ops-select--sm"
                  disabled={!cfg.manual}
                  value={cfg.manualResolution || '1280x720'}
                  onChange={(e) => setCfg((c) => ({ ...c, manualResolution: e.target.value }))}
                >
                  {manualResOptions.map((r) => <option key={r} value={r}>{r}</option>)}
                </select>
              </label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                <span style={{ color: 'var(--text-secondary)' }}>{t('operations.webcast.bandwidthLabel')}</span>
                <select
                  className="ops-select ops-select--sm"
                  disabled={!cfg.manual}
                  value={cfg.manualBandwidth ?? 2048}
                  onChange={(e) => setCfg((c) => ({ ...c, manualBandwidth: Number(e.target.value) }))}
                >
                  {manualBwOptions.map((bw) => <option key={bw} value={bw}>{bw} kbps</option>)}
                </select>
              </label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                <span style={{ color: 'var(--text-secondary)' }}>{t('operations.webcast.manualFormatLabel')}</span>
                <select
                  className="ops-select ops-select--sm"
                  disabled={!cfg.manual}
                  value={cfg.manualFormat || 'flv'}
                  onChange={(e) => setCfg((c) => ({ ...c, manualFormat: e.target.value }))}
                >
                  {manualFmtOptions.map((f) => <option key={f} value={f}>{f.toUpperCase()}</option>)}
                </select>
              </label>
            </div>

            <label style={{ display: 'flex', flexDirection: 'column', gap: 2, fontSize: 11 }}>
              <span style={{ color: 'var(--text-secondary)' }}>{t('operations.webcast.manualUrlLabel')}</span>
              <input
                className="ops-input ops-input--sm ops-mono"
                disabled={!cfg.manual}
                placeholder="rtmp://stream.example.com/live/key"
                value={cfg.manualUrl || ''}
                onChange={(e) => setCfg((c) => ({ ...c, manualUrl: e.target.value }))}
              />
            </label>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 'auto' }}>
            <button
              type="button"
              className="ops-btn ops-btn--xs ops-btn--primary"
              disabled={loading || saving || !mcuId}
              onClick={() => void handleSave()}
            >
              {saving ? <Loader2 size={11} className="ops-spin" /> : <Save size={11} />}
              <span>{t('operations.webcast.saveBtn')}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Webcast Viewers / Participation Requests & Move to Webcast */}
      <div className="ops-subpanel" style={{ padding: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: 12 }}>
            <Users size={13} color="var(--text-accent)" />
            {t('operations.webcast.requestsTitle', { count: requests.length })}
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
            <select
              className="ops-select ops-select--sm"
              style={{ maxWidth: 220 }}
              disabled={!conf.active || movableParts.length === 0 || movingPart}
              value={moveTarget}
              onChange={(e) => setMoveTarget(e.target.value)}
            >
              <option value="">{t('operations.webcast.moveSelectPlaceholder')}</option>
              {movableParts.slice(0, 120).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name || p.id} ({p.id})
                </option>
              ))}
            </select>
            <button
              type="button"
              className="ops-btn ops-btn--xs ops-btn--sky-soft"
              disabled={!conf.active || !moveTarget || movingPart}
              onClick={() => void handleMoveToWebcast()}
            >
              {movingPart ? <Loader2 size={11} className="ops-spin" /> : <ArrowRightLeft size={11} />}
              <span>{t('operations.webcast.moveBtn')}</span>
            </button>
          </div>
        </div>

        {requests.length === 0 ? (
          <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
            {t('operations.webcast.emptyRequests')}
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 140, overflowY: 'auto' }}>
            {requests.map((r) => (
              <div
                key={r.account}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  padding: '4px 8px',
                  backgroundColor: 'var(--surface-sub)',
                  fontSize: 11.5,
                }}
              >
                <div style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  <b>{r.name || r.account}</b>{' '}
                  <span className="ops-mono" style={{ color: 'var(--text-muted)' }}>({r.account})</span>
                </div>
                <div style={{ display: 'inline-flex', gap: 4, flexShrink: 0 }}>
                  <button
                    type="button"
                    className="ops-btn ops-btn--xs ops-btn--success"
                    disabled={busyReq === r.account}
                    onClick={() => void handleAcceptRequest(r.account)}
                  >
                    <Check size={11} /> {t('operations.webcast.acceptBtn')}
                  </button>
                  <button
                    type="button"
                    className="ops-btn ops-btn--xs ops-btn--red-soft"
                    disabled={busyReq === r.account}
                    onClick={() => void handleRejectRequest(r.account)}
                  >
                    <X size={11} /> {t('operations.webcast.rejectBtn')}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
