import { useState, type FC, type FormEvent } from 'react';
import { Save, Settings } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { SmartLayoutPicker } from '@/components/SmartLayoutPicker';
import { useSaveSystemSettingsMutation, useSystemSettingsQuery } from '@/queries';
import type { VinteoSystemSettings } from '@/types/vinteo';

const DEFAULT_SETTINGS: VinteoSystemSettings = {
  defaultMosaic: '105',
  defaultBandwidthKbps: 2048,
  defaultAudioChannels: 2,
  autoRecordNewRooms: false,
  webrtcMode: 'client',
  sipDomain: 'vinteo.local',
  h323Gatekeeper: '',
  ntpServer: 'pool.ntp.org',
  sessionTimeoutMin: 480,
};

export const SystemSettingsView: FC<{ mcuId: string; say: (m: string, lvl?: 'info' | 'warn' | 'error') => void }> = ({ mcuId, say }) => {
  const { t } = useTranslation();
  const { data } = useSystemSettingsQuery(mcuId, !!mcuId);
  const saveMut = useSaveSystemSettingsMutation(mcuId);
  const [draft, setDraft] = useState<Partial<VinteoSystemSettings>>({});
  const form: VinteoSystemSettings = { ...DEFAULT_SETTINGS, ...data, ...draft };
  const setForm = (updater: (prev: VinteoSystemSettings) => VinteoSystemSettings) => {
    setDraft((prev) => updater({ ...DEFAULT_SETTINGS, ...data, ...prev }));
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    await saveMut.mutateAsync(form);
    setDraft({});
    say(t('admin.settings.saved'));
  };

  return (
    <form className="ops-subpanel" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 12 }} onSubmit={(e) => void submit(e)}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: 13 }}>
        <Settings size={14} color="var(--text-accent)" />
        {t('admin.settings.title')}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10, fontSize: 11.5 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <span>{t('admin.settings.defaultLayout')}</span>
          <SmartLayoutPicker
            currentCode={form.defaultMosaic}
            onSelect={(code) => setForm((f) => ({ ...f, defaultMosaic: code }))}
            fullWidth
            size="sm"
            headerTitle={t('admin.settings.defaultLayout')}
          />
        </div>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <span>{t('admin.settings.defaultBandwidth')}</span>
          <input type="number" className="ops-input ops-input--sm" value={form.defaultBandwidthKbps} onChange={(e) => setForm((f) => ({ ...f, defaultBandwidthKbps: Number(e.target.value) }))} />
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <span>{t('admin.settings.defaultAudioChannels')}</span>
          <select className="ops-select ops-select--sm" value={form.defaultAudioChannels} onChange={(e) => setForm((f) => ({ ...f, defaultAudioChannels: Number(e.target.value) }))}>
            <option value={1}>{t('admin.settings.audioMono')}</option>
            <option value={2}>{t('admin.settings.audioStereo')}</option>
            <option value={4}>{t('admin.settings.audioMulti')}</option>
          </select>
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <span>{t('admin.settings.webrtcMode')}</span>
          <select className="ops-select ops-select--sm" value={form.webrtcMode} onChange={(e) => setForm((f) => ({ ...f, webrtcMode: e.target.value as 'client' | 'server' }))}>
            <option value="client">{t('admin.settings.webrtcClient')}</option>
            <option value="server">{t('admin.settings.webrtcServer')}</option>
          </select>
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <span>{t('admin.settings.sipDomain')}</span>
          <input className="ops-input ops-input--sm" value={form.sipDomain} onChange={(e) => setForm((f) => ({ ...f, sipDomain: e.target.value }))} />
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <span>{t('admin.settings.h323Gatekeeper')}</span>
          <input className="ops-input ops-input--sm" value={form.h323Gatekeeper} onChange={(e) => setForm((f) => ({ ...f, h323Gatekeeper: e.target.value }))} placeholder={t('admin.settings.h323Placeholder')} />
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <span>{t('admin.settings.ntpServer')}</span>
          <input className="ops-input ops-input--sm" value={form.ntpServer} onChange={(e) => setForm((f) => ({ ...f, ntpServer: e.target.value }))} />
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <span>{t('admin.settings.sessionTimeout')}</span>
          <input type="number" className="ops-input ops-input--sm" value={form.sessionTimeoutMin} onChange={(e) => setForm((f) => ({ ...f, sessionTimeoutMin: Number(e.target.value) }))} />
        </label>
      </div>
      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <button type="submit" className="ops-btn ops-btn--sm ops-btn--primary" disabled={saveMut.isPending}>
          <Save size={12} /> {saveMut.isPending ? t('admin.settings.savingBtn') : t('admin.settings.saveBtn')}
        </button>
      </div>
    </form>
  );
};

export default SystemSettingsView;
