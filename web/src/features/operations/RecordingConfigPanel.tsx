import { useCallback, useEffect, useMemo, useState, type FC } from 'react';
import { Circle, Loader2, RefreshCw, Save, Square, Video } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { opsApi } from '@/services';
import {
  BANDWIDTH_KBPS_OPTIONS,
  type ConferenceSummary,
  type RecordingConfig,
} from '@/types/vinteo';
import { getErrorMessage } from '@/utils/formatters';

export interface RecordingConfigPanelProps {
  mcuId: string;
  conf: ConferenceSummary;
  pendingToggle?: boolean;
  onToggleRecording?: (on: boolean) => Promise<void> | void;
  say?: (msg: string, level?: 'info' | 'warn' | 'error') => void;
}

const REC_RESOLUTIONS = ['1920x1080', '1280x720', '640x360'];

export const RecordingConfigPanel: FC<RecordingConfigPanelProps> = ({
  mcuId,
  conf,
  pendingToggle = false,
  onToggleRecording,
  say,
}) => {
  const { t } = useTranslation();
  const confId = String(conf.id);

  const [cfg, setCfg] = useState<RecordingConfig>({
    resolution: '1280x720',
    bandwidth: 2048,
    onlyAudio: false,
    recordProtocols: false,
  });
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadConfig = useCallback(async () => {
    if (!mcuId || !confId) return;
    setLoading(true);
    setError(null);
    try {
      const data = await opsApi.getRecordingConfig(mcuId, confId);
      if (data && typeof data === 'object') {
        setCfg({
          resolution: data.resolution || '1280x720',
          bandwidth: typeof data.bandwidth === 'number' && data.bandwidth > 0 ? data.bandwidth : 2048,
          onlyAudio: Boolean(data.onlyAudio ?? data.recordAudioOnly),
          recordProtocols: Boolean(data.recordProtocols),
        });
      }
    } catch (err) {
      setError(getErrorMessage(err, t('operations.recording.loadError')));
    } finally {
      setLoading(false);
    }
  }, [mcuId, confId, t]);

  useEffect(() => {
    let cancelled = false;
    if (!mcuId || !confId) return;
    const timer = window.setTimeout(() => {
      if (!cancelled) void loadConfig();
    }, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [mcuId, confId, loadConfig]);

  const resolutionOptions = useMemo(() => {
    const cur = cfg.resolution?.trim();
    if (cur && !REC_RESOLUTIONS.includes(cur)) return [cur, ...REC_RESOLUTIONS];
    return REC_RESOLUTIONS;
  }, [cfg.resolution]);

  const bandwidthOptions = useMemo(() => {
    const base = [...BANDWIDTH_KBPS_OPTIONS] as number[];
    const cur = cfg.bandwidth;
    if (typeof cur === 'number' && cur > 0 && !base.includes(cur)) {
      return [cur, ...base].sort((a, b) => a - b);
    }
    return base;
  }, [cfg.bandwidth]);

  const handleSave = async () => {
    if (!mcuId || !confId || saving) return;
    setSaving(true);
    setError(null);
    try {
      const payload: Partial<RecordingConfig> = {
        resolution: cfg.resolution || '1280x720',
        bandwidth: Number(cfg.bandwidth) || 2048,
        onlyAudio: Boolean(cfg.onlyAudio),
        recordProtocols: Boolean(cfg.recordProtocols),
      };
      const saved = await opsApi.updateRecordingConfig(mcuId, confId, payload);
      if (saved && typeof saved === 'object') {
        setCfg({
          resolution: saved.resolution || payload.resolution,
          bandwidth: typeof saved.bandwidth === 'number' && saved.bandwidth > 0 ? saved.bandwidth : payload.bandwidth,
          onlyAudio: Boolean(saved.onlyAudio ?? payload.onlyAudio),
          recordProtocols: Boolean(saved.recordProtocols ?? payload.recordProtocols),
        });
      }
      say?.(t('operations.recording.savedToast'));
    } catch (err) {
      const msg = getErrorMessage(err, t('operations.recording.saveError'));
      setError(msg);
      say?.(msg, 'error');
    } finally {
      setSaving(false);
    }
  };

  const isRecording = Boolean(conf.recording);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {/* Live status & quick Start / Stop bar */}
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
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
          <Video size={14} color={isRecording ? 'var(--icon-red)' : 'var(--icon-teal)'} />
          <span style={{ fontWeight: 700, fontSize: 12 }}>{t('operations.recording.title')}</span>
          {isRecording ? (
            <span className="ops-badge ops-badge--red">
              <Circle size={8} fill="currentColor" /> {t('operations.recording.statusActive')}
            </span>
          ) : (
            <span className="ops-badge">{t('operations.recording.statusIdle')}</span>
          )}
          {!conf.active && (
            <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
              {t('operations.recording.inactiveHint')}
            </span>
          )}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button
            type="button"
            className="ops-btn ops-btn--xs"
            disabled={loading}
            onClick={() => void loadConfig()}
            title={t('common.refresh')}
          >
            <RefreshCw size={11} color="var(--icon-sky)" className={loading ? 'ops-spin' : undefined} />
          </button>
          {onToggleRecording && (
            <button
              type="button"
              className={`ops-btn ops-btn--xs ${isRecording ? 'ops-btn--red-tint' : 'ops-btn--red-soft'}`}
              disabled={!conf.active || pendingToggle}
              title={!conf.active ? t('operations.recording.inactiveHint') : undefined}
              onClick={() => void onToggleRecording(!isRecording)}
            >
              {pendingToggle ? (
                <Loader2 size={11} className="ops-spin" />
              ) : isRecording ? (
                <Square size={10} fill="currentColor" />
              ) : (
                <Circle size={10} fill="currentColor" />
              )}
              <span>{isRecording ? t('operations.recording.stopBtn') : t('operations.recording.startBtn')}</span>
            </button>
          )}
        </div>
      </div>

      {error && <div className="ops-error-box">{error}</div>}

      {/* Vinteo 2.42.4 RecordingSettings form */}
      <div className="ops-subpanel" style={{ padding: 10, display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span style={{ fontWeight: 700, fontSize: 12 }}>{t('operations.recording.settingsHeading')}</span>
          <span className="ops-mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
            #{conf.number || conf.id}
          </span>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 8, fontSize: 11.5 }}>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
            <span style={{ color: 'var(--text-secondary)' }}>{t('operations.recording.resolutionLabel')}</span>
            <select
              className="ops-select ops-select--sm"
              disabled={loading || Boolean(cfg.onlyAudio)}
              value={cfg.resolution || '1280x720'}
              onChange={(e) => setCfg((c) => ({ ...c, resolution: e.target.value }))}
            >
              {resolutionOptions.map((r) => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>
          </label>

          <label style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
            <span style={{ color: 'var(--text-secondary)' }}>{t('operations.recording.bandwidthLabel')}</span>
            <select
              className="ops-select ops-select--sm"
              disabled={loading}
              value={cfg.bandwidth ?? 2048}
              onChange={(e) => setCfg((c) => ({ ...c, bandwidth: Number(e.target.value) }))}
            >
              {bandwidthOptions.map((bw) => (
                <option key={bw} value={bw}>{bw} kbps</option>
              ))}
            </select>
          </label>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 8, fontSize: 11.5 }}>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
            <input
              type="checkbox"
              disabled={loading}
              checked={Boolean(cfg.onlyAudio)}
              onChange={(e) => setCfg((c) => ({ ...c, onlyAudio: e.target.checked }))}
            />
            <span>{t('operations.recording.onlyAudioLabel')}</span>
          </label>

          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
            <input
              type="checkbox"
              disabled={loading}
              checked={Boolean(cfg.recordProtocols)}
              onChange={(e) => setCfg((c) => ({ ...c, recordProtocols: e.target.checked }))}
            />
            <span>{t('operations.recording.recordProtocolsLabel')}</span>
          </label>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
            {t('operations.recording.applyHint')}
          </span>
          <button
            type="button"
            className="ops-btn ops-btn--xs ops-btn--primary"
            disabled={loading || saving || !mcuId}
            onClick={() => void handleSave()}
          >
            {saving ? <Loader2 size={11} className="ops-spin" /> : <Save size={11} />}
            <span>{t('operations.recording.saveBtn')}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
