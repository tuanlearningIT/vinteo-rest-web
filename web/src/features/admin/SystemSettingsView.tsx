import { useState, type FC, type FormEvent } from 'react';
import { Save, Settings } from 'lucide-react';
import { useSaveSystemSettingsMutation, useSystemSettingsQuery } from '@/queries';
import { MOSAIC_LIST, type VinteoSystemSettings } from '@/types/vinteo';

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
    say('Đã lưu cấu hình hệ thống Vinteo');
  };

  return (
    <form className="ops-subpanel" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 12 }} onSubmit={(e) => void submit(e)}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: 13 }}>
        <Settings size={14} color="var(--text-accent)" />
        Cấu hình Hệ thống (System Settings)
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10, fontSize: 11.5 }}>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <span>Bố cục mặc định</span>
          <select className="ops-select ops-select--sm" value={form.defaultMosaic} onChange={(e) => setForm((f) => ({ ...f, defaultMosaic: e.target.value }))}>
            {MOSAIC_LIST.slice(0, 20).map((m) => (
              <option key={m.code} value={m.code}>{m.code} — {m.label}</option>
            ))}
          </select>
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <span>Băng thông mặc định (kbps)</span>
          <input type="number" className="ops-input ops-input--sm" value={form.defaultBandwidthKbps} onChange={(e) => setForm((f) => ({ ...f, defaultBandwidthKbps: Number(e.target.value) }))} />
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <span>Số kênh Audio mặc định</span>
          <select className="ops-select ops-select--sm" value={form.defaultAudioChannels} onChange={(e) => setForm((f) => ({ ...f, defaultAudioChannels: Number(e.target.value) }))}>
            <option value={1}>1 (Mono)</option>
            <option value={2}>2 (Stereo)</option>
            <option value={4}>4 (Multi-channel)</option>
          </select>
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <span>Chế độ WebRTC</span>
          <select className="ops-select ops-select--sm" value={form.webrtcMode} onChange={(e) => setForm((f) => ({ ...f, webrtcMode: e.target.value as 'client' | 'server' }))}>
            <option value="client">Theo thiết bị Client</option>
            <option value="server">Ép theo Server</option>
          </select>
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <span>SIP Domain</span>
          <input className="ops-input ops-input--sm" value={form.sipDomain} onChange={(e) => setForm((f) => ({ ...f, sipDomain: e.target.value }))} />
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <span>H.323 Gatekeeper</span>
          <input className="ops-input ops-input--sm" value={form.h323Gatekeeper} onChange={(e) => setForm((f) => ({ ...f, h323Gatekeeper: e.target.value }))} placeholder="VD: 192.168.100.10" />
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <span>NTP Server</span>
          <input className="ops-input ops-input--sm" value={form.ntpServer} onChange={(e) => setForm((f) => ({ ...f, ntpServer: e.target.value }))} />
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <span>Session Timeout (phút)</span>
          <input type="number" className="ops-input ops-input--sm" value={form.sessionTimeoutMin} onChange={(e) => setForm((f) => ({ ...f, sessionTimeoutMin: Number(e.target.value) }))} />
        </label>
      </div>
      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <button type="submit" className="ops-btn ops-btn--sm ops-btn--primary" disabled={saveMut.isPending}>
          <Save size={12} /> {saveMut.isPending ? 'Đang lưu...' : 'Lưu cấu hình'}
        </button>
      </div>
    </form>
  );
};

export default SystemSettingsView;
