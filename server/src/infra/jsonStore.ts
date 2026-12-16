// Atomic JSON persistence store for console data (branding, templates, schedules, addressbook, settings)
import { randomBytes } from 'node:crypto';
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { DEFAULT_BRANDING } from '../../../shared/constants.ts';
import type {
  AddressEntry,
  AddressGroup,
  BrandingConfig,
  DeveloperLogEntry,
  OAuthApiKeyEntry,
  ScheduleItem,
  SecurityLogEntry,
  TemplateItem,
  VinteoGateway,
  VinteoSystemSettings,
  VinteoWebhookConfig,
} from '../types/server.ts';

interface StorePayload {
  branding: BrandingConfig;
  templates: TemplateItem[];
  schedules: ScheduleItem[];
  addressGroups: AddressGroup[];
  addressEntries: AddressEntry[];
  settings: { defaultProtocol: string; autoReconnect: boolean };
  systemSettings: VinteoSystemSettings;
  gateways: VinteoGateway[];
  webhooks: VinteoWebhookConfig[];
  oauthKeys: OAuthApiKeyEntry[];
  securityLogs: SecurityLogEntry[];
  developerLogs: DeveloperLogEntry[];
}

const DEFAULT_SYSTEM_SETTINGS: VinteoSystemSettings = {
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

const DEFAULT_DATA: StorePayload = {
  branding: { ...DEFAULT_BRANDING },
  templates: [],
  schedules: [],
  addressGroups: [],
  addressEntries: [],
  settings: {
    defaultProtocol: 'SIP',
    autoReconnect: false,
  },
  systemSettings: { ...DEFAULT_SYSTEM_SETTINGS },
  gateways: [
    { id: 'gw_sip_main', name: 'SIP Trunk Primary', protocol: 'SIP', address: '192.168.100.26', port: 5060, status: 'active', activeCalls: 0, maxCalls: 60, tls: false },
    { id: 'gw_h323_main', name: 'H.323 Gatekeeper', protocol: 'H323', address: '192.168.100.26', port: 1719, status: 'active', activeCalls: 0, maxCalls: 40 },
    { id: 'gw_webrtc_edge', name: 'WebRTC Media Edge', protocol: 'WebRTC', address: '192.168.100.26', port: 443, status: 'active', activeCalls: 0, maxCalls: 120, tls: true },
  ],
  webhooks: [],
  oauthKeys: [],
  securityLogs: [],
  developerLogs: [],
};

const LOGO_MIMES: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
};

export async function atomicWriteJson(filePath: string, obj: unknown): Promise<void> {
  await mkdir(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.${process.pid}.${Date.now()}.${randomBytes(4).toString('hex')}.tmp`;
  await writeFile(tmp, JSON.stringify(obj, null, 2), 'utf8');
  for (let i = 0; i < 6; i++) {
    try {
      await rename(tmp, filePath);
      return;
    } catch (err: any) {
      if ((err.code === 'EPERM' || err.code === 'EBUSY') && i < 5) {
        await new Promise((r) => setTimeout(r, 40 * (i + 1)));
        continue;
      }
      await unlink(tmp).catch(() => {});
      throw err;
    }
  }
}

export async function createJsonStore(dataDir: string) {
  const storePath = path.join(dataDir, 'store.json');
  await mkdir(dataDir, { recursive: true });

  let data: StorePayload = structuredClone(DEFAULT_DATA);
  try {
    const raw = await readFile(storePath, 'utf8');
    const parsed = JSON.parse(raw);
    data = {
      ...structuredClone(DEFAULT_DATA),
      ...parsed,
      branding: { ...DEFAULT_DATA.branding, ...(parsed.branding || {}) },
      settings: { ...DEFAULT_DATA.settings, ...(parsed.settings || {}) },
    };
  } catch (err: any) {
    if (err?.code !== 'ENOENT') throw err;
    await atomicWriteJson(storePath, data);
  }

  let writeChain = Promise.resolve();
  const persist = () => {
    const snap = structuredClone(data);
    writeChain = writeChain.then(() => atomicWriteJson(storePath, snap)).catch((e: any) => {
      console.error('[jsonStore] persist failed:', e.message);
    });
    return writeChain;
  };

  return {
    getAll: () => data,
    getBranding: () => data.branding,
    async updateBranding(patch: Partial<BrandingConfig>): Promise<BrandingConfig> {
      const clean: Partial<BrandingConfig> = {};
      if (typeof patch.appName === 'string') clean.appName = patch.appName.slice(0, 80);
      if (typeof patch.subtitle === 'string') clean.subtitle = patch.subtitle.slice(0, 120);
      if (typeof patch.org === 'string') clean.org = patch.org.slice(0, 120);
      if (typeof patch.accent === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(patch.accent)) clean.accent = patch.accent;
      if (typeof patch.logoUrl === 'string') {
        const u = patch.logoUrl.trim();
        if (u === '' || u.startsWith('/') || /^https?:\/\//i.test(u)) clean.logoUrl = u.slice(0, 512);
      }
      data.branding = { ...data.branding, ...clean };
      await persist();
      return data.branding;
    },
    async saveLogo(base64Data: string, extHint = '.png'): Promise<BrandingConfig> {
      const ext = LOGO_MIMES[extHint.toLowerCase()] ? extHint.toLowerCase() : '.png';
      const buf = Buffer.from(base64Data, 'base64');
      if (!buf.length || buf.length > 512 * 1024) {
        throw new Error('Logo không hợp lệ hoặc vượt quá 512KB');
      }
      for (const e of Object.keys(LOGO_MIMES)) {
        await unlink(path.join(dataDir, `brand-logo${e}`)).catch(() => {});
      }
      await writeFile(path.join(dataDir, `brand-logo${ext}`), buf);
      data.branding = { ...data.branding, logoUrl: `/api/branding/logo?v=${Date.now()}` };
      await persist();
      return data.branding;
    },
    async deleteLogo(): Promise<BrandingConfig> {
      for (const e of Object.keys(LOGO_MIMES)) {
        await unlink(path.join(dataDir, `brand-logo${e}`)).catch(() => {});
      }
      data.branding = { ...data.branding, logoUrl: '' };
      await persist();
      return data.branding;
    },
    async readLogo(): Promise<{ buf: Buffer; mime: string; isSvg: boolean } | null> {
      for (const [ext, mime] of Object.entries(LOGO_MIMES)) {
        try {
          const buf = await readFile(path.join(dataDir, `brand-logo${ext}`));
          return { buf, mime, isSvg: ext === '.svg' };
        } catch { /* next */ }
      }
      return null;
    },

    listTemplates: () => data.templates,
    async upsertTemplate(item: TemplateItem): Promise<TemplateItem> {
      const idx = data.templates.findIndex((t) => t.id === item.id);
      if (idx >= 0) data.templates[idx] = { ...data.templates[idx], ...item, updatedAt: Date.now() };
      else data.templates.push({ ...item, createdAt: Date.now() });
      await persist();
      return idx >= 0 ? data.templates[idx] : data.templates[data.templates.length - 1];
    },
    async deleteTemplate(id: string): Promise<void> {
      data.templates = data.templates.filter((t) => t.id !== id);
      await persist();
    },

    listSchedules: () => data.schedules,
    async upsertSchedule(item: ScheduleItem): Promise<ScheduleItem> {
      const idx = data.schedules.findIndex((s) => s.id === item.id);
      if (idx >= 0) data.schedules[idx] = { ...data.schedules[idx], ...item, updatedAt: Date.now() };
      else data.schedules.push({ ...item, createdAt: Date.now() });
      await persist();
      return idx >= 0 ? data.schedules[idx] : data.schedules[data.schedules.length - 1];
    },
    async deleteSchedule(id: string): Promise<void> {
      data.schedules = data.schedules.filter((s) => s.id !== id);
      await persist();
    },

    listAddressGroups: () => data.addressGroups,
    listAddressEntries: () => data.addressEntries,
    async upsertAddressGroup(g: AddressGroup): Promise<AddressGroup> {
      const nextParent = g.parentId || null;
      if (nextParent) {
        if (nextParent === g.id) throw new Error('Không thể chọn chính nhóm này làm nhóm cha');
        const byId = new Map(data.addressGroups.map((x) => [x.id, x]));
        let cur: string | null = nextParent;
        const seen = new Set<string>([g.id]);
        while (cur) {
          if (seen.has(cur)) throw new Error('Không thể di chuyển nhóm vào nhóm con của chính nó');
          seen.add(cur);
          cur = byId.get(cur)?.parentId || null;
        }
      }
      const normalized: AddressGroup = { id: g.id, name: g.name, parentId: nextParent };
      const idx = data.addressGroups.findIndex((x) => x.id === g.id);
      if (idx >= 0) data.addressGroups[idx] = { ...data.addressGroups[idx], ...normalized };
      else data.addressGroups.push(normalized);
      await persist();
      return idx >= 0 ? data.addressGroups[idx] : data.addressGroups[data.addressGroups.length - 1];
    },
    async deleteAddressGroup(id: string): Promise<void> {
      const target = data.addressGroups.find((x) => x.id === id);
      const fallbackParent = target?.parentId ?? null;
      data.addressGroups = data.addressGroups
        .filter((x) => x.id !== id)
        .map((x) => (x.parentId === id ? { ...x, parentId: fallbackParent } : x));
      data.addressEntries = data.addressEntries.map((e) => (e.groupId === id ? { ...e, groupId: fallbackParent } : e));
      await persist();
    },
    async upsertAddressEntry(e: AddressEntry): Promise<AddressEntry> {
      const idx = data.addressEntries.findIndex((x) => x.id === e.id);
      if (idx >= 0) data.addressEntries[idx] = { ...data.addressEntries[idx], ...e };
      else data.addressEntries.push(e);
      await persist();
      return idx >= 0 ? data.addressEntries[idx] : data.addressEntries[data.addressEntries.length - 1];
    },
    async deleteAddressEntry(id: string): Promise<void> {
      data.addressEntries = data.addressEntries.filter((x) => x.id !== id);
      await persist();
    },

    getSettings: () => data.settings,
    async updateSettings(patch: Partial<StorePayload['settings']>) {
      data.settings = { ...data.settings, ...patch };
      await persist();
      return data.settings;
    },

    getSystemSettings: () => data.systemSettings || DEFAULT_SYSTEM_SETTINGS,
    async updateSystemSettings(patch: Partial<VinteoSystemSettings>): Promise<VinteoSystemSettings> {
      data.systemSettings = { ...(data.systemSettings || DEFAULT_SYSTEM_SETTINGS), ...patch };
      await persist();
      return data.systemSettings;
    },

    listGateways: () => data.gateways || [],
    async upsertGateway(gw: VinteoGateway): Promise<VinteoGateway> {
      if (!Array.isArray(data.gateways)) data.gateways = [];
      const idx = data.gateways.findIndex((g) => g.id === gw.id);
      if (idx >= 0) data.gateways[idx] = { ...data.gateways[idx], ...gw };
      else data.gateways.push(gw);
      await persist();
      return idx >= 0 ? data.gateways[idx] : data.gateways[data.gateways.length - 1];
    },
    async deleteGateway(id: string): Promise<void> {
      data.gateways = (data.gateways || []).filter((g) => g.id !== id);
      await persist();
    },

    listWebhooks: () => data.webhooks || [],
    async upsertWebhook(wh: VinteoWebhookConfig): Promise<VinteoWebhookConfig> {
      if (!Array.isArray(data.webhooks)) data.webhooks = [];
      const idx = data.webhooks.findIndex((w) => w.id === wh.id);
      if (idx >= 0) data.webhooks[idx] = { ...data.webhooks[idx], ...wh };
      else data.webhooks.push(wh);
      await persist();
      return idx >= 0 ? data.webhooks[idx] : data.webhooks[data.webhooks.length - 1];
    },
    async deleteWebhook(id: string): Promise<void> {
      data.webhooks = (data.webhooks || []).filter((w) => w.id !== id);
      await persist();
    },

    listOAuthKeys: () => data.oauthKeys || [],
    async upsertOAuthKey(entry: OAuthApiKeyEntry): Promise<OAuthApiKeyEntry> {
      if (!Array.isArray(data.oauthKeys)) data.oauthKeys = [];
      const idx = data.oauthKeys.findIndex((k) => k.id === entry.id);
      if (idx >= 0) data.oauthKeys[idx] = { ...data.oauthKeys[idx], ...entry };
      else data.oauthKeys.push(entry);
      await persist();
      return idx >= 0 ? data.oauthKeys[idx] : data.oauthKeys[data.oauthKeys.length - 1];
    },
    async deleteOAuthKey(id: string): Promise<void> {
      data.oauthKeys = (data.oauthKeys || []).filter((k) => k.id !== id);
      await persist();
    },

    listSecurityLogs: () => data.securityLogs || [],
    async appendSecurityLog(entry: SecurityLogEntry): Promise<void> {
      if (!Array.isArray(data.securityLogs)) data.securityLogs = [];
      data.securityLogs.unshift(entry);
      if (data.securityLogs.length > 500) data.securityLogs.length = 500;
      await persist();
    },

    listDeveloperLogs: () => data.developerLogs || [],
    async appendDeveloperLog(entry: DeveloperLogEntry): Promise<void> {
      if (!Array.isArray(data.developerLogs)) data.developerLogs = [];
      data.developerLogs.unshift(entry);
      if (data.developerLogs.length > 500) data.developerLogs.length = 500;
      await persist();
    },
    flush: () => writeChain,
  };
}

export type JsonStore = Awaited<ReturnType<typeof createJsonStore>>;
