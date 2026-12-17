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
  StoredOAuthApiKeyEntry,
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
  oauthKeys: StoredOAuthApiKeyEntry[];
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
  gateways: [],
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

const BG_MIMES: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
};

const DANGEROUS_SVG_PATTERNS = [
  /<script\b/i,
  /\bon[a-z]+\s*=/i,
  /javascript\s*:/i,
  /<foreignObject\b/i,
  /<embed\b/i,
  /<object\b/i,
  /<iframe\b/i,
  /<meta\b/i,
  /<link\b/i,
  /<!ENTITY\b/i,
  /<!DOCTYPE\b/i,
  /xlink:href\s*=\s*["']?\s*(?:javascript:|data\s*:\s*text\/html)/i,
  /data\s*:\s*text\/html/i,
];

function validateLogoBuffer(buf: Buffer, ext: string): void {
  if (ext === '.png') {
    const ok = buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 && buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a;
    if (!ok) throw new Error('Tệp PNG không đúng định dạng ảnh hợp lệ');
    return;
  }
  if (ext === '.jpg' || ext === '.jpeg') {
    const ok = buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    if (!ok) throw new Error('Tệp JPEG không đúng định dạng ảnh hợp lệ');
    return;
  }
  if (ext === '.webp') {
    const ok = buf.length >= 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP';
    if (!ok) throw new Error('Tệp WEBP không đúng định dạng ảnh hợp lệ');
    return;
  }
  if (ext === '.svg') {
    const text = buf.toString('utf8').trim();
    if (!text.includes('<svg') || (!text.startsWith('<svg') && !text.startsWith('<?xml') && !text.startsWith('<!--'))) {
      throw new Error('Tệp SVG không đúng cấu trúc hợp lệ');
    }
    for (const pat of DANGEROUS_SVG_PATTERNS) {
      if (pat.test(text)) {
        throw new Error('Tệp SVG chứa mã kịch bản hoặc thuộc tính không an toàn');
      }
    }
  }
}

function sanitizeOAuthKey(entry: StoredOAuthApiKeyEntry): OAuthApiKeyEntry {
  const { secretHash: _secretHash, keyPrefix: _keyPrefix, ...pub } = entry;
  return pub;
}

function deriveKeyPrefix(entry: StoredOAuthApiKeyEntry): string | null {
  if (typeof entry.keyPrefix === 'string' && entry.keyPrefix.length >= 10) {
    return entry.keyPrefix.slice(0, 10);
  }
  if (typeof entry.prefix === 'string' && entry.prefix.startsWith('vtk_') && entry.prefix.length >= 10) {
    return entry.prefix.slice(0, 10);
  }
  return null;
}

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

  const oauthKeysByPrefix = new Map<string, StoredOAuthApiKeyEntry[]>();
  const rebuildOAuthKeyIndex = () => {
    oauthKeysByPrefix.clear();
    for (const k of data.oauthKeys || []) {
      const pfx = deriveKeyPrefix(k);
      if (!pfx) continue;
      if (!k.keyPrefix) k.keyPrefix = pfx;
      const bucket = oauthKeysByPrefix.get(pfx);
      if (bucket) bucket.push(k);
      else oauthKeysByPrefix.set(pfx, [k]);
    }
  };
  rebuildOAuthKeyIndex();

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
      if (typeof patch.backgroundUrl === 'string') {
        const u = patch.backgroundUrl.trim();
        if (u === '' || u.startsWith('/') || /^https?:\/\//i.test(u)) clean.backgroundUrl = u.slice(0, 512);
      }
      data.branding = { ...data.branding, ...clean };
      await persist();
      return data.branding;
    },
    async saveLogo(base64Data: string, extHint = '.png'): Promise<BrandingConfig> {
      const normalized = extHint.toLowerCase();
      if (!LOGO_MIMES[normalized]) {
        throw new Error('Định dạng logo không được hỗ trợ (chỉ PNG, JPG, WEBP, SVG)');
      }
      const ext = normalized;
      const cleanedB64 = String(base64Data || '').replace(/\s+/g, '');
      if (!cleanedB64 || !/^[A-Za-z0-9+/]+={0,2}$/.test(cleanedB64)) {
        throw new Error('Dữ liệu ảnh base64 không hợp lệ');
      }
      const buf = Buffer.from(cleanedB64, 'base64');
      if (!buf.length || buf.length > 512 * 1024) {
        throw new Error('Logo không hợp lệ hoặc vượt quá 512KB');
      }
      validateLogoBuffer(buf, ext);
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
    async saveBackground(base64Data: string, extHint = '.jpg'): Promise<BrandingConfig> {
      const normalized = extHint.toLowerCase();
      if (!BG_MIMES[normalized]) {
        throw new Error('Định dạng hình nền không được hỗ trợ (chỉ PNG, JPG, WEBP)');
      }
      const ext = normalized;
      const cleanedB64 = String(base64Data || '').replace(/\s+/g, '');
      if (!cleanedB64 || !/^[A-Za-z0-9+/]+={0,2}$/.test(cleanedB64)) {
        throw new Error('Dữ liệu hình nền base64 không hợp lệ');
      }
      const buf = Buffer.from(cleanedB64, 'base64');
      if (!buf.length || buf.length > 2 * 1024 * 1024) {
        throw new Error('Hình nền không hợp lệ hoặc vượt quá 2MB');
      }
      validateLogoBuffer(buf, ext);
      for (const e of Object.keys(BG_MIMES)) {
        await unlink(path.join(dataDir, `brand-bg${e}`)).catch(() => {});
      }
      await writeFile(path.join(dataDir, `brand-bg${ext}`), buf);
      data.branding = { ...data.branding, backgroundUrl: `/api/branding/background?v=${Date.now()}` };
      await persist();
      return data.branding;
    },
    async deleteBackground(): Promise<BrandingConfig> {
      for (const e of Object.keys(BG_MIMES)) {
        await unlink(path.join(dataDir, `brand-bg${e}`)).catch(() => {});
      }
      data.branding = { ...data.branding, backgroundUrl: '' };
      await persist();
      return data.branding;
    },
    async readBackground(): Promise<{ buf: Buffer; mime: string } | null> {
      for (const [ext, mime] of Object.entries(BG_MIMES)) {
        try {
          const buf = await readFile(path.join(dataDir, `brand-bg${ext}`));
          return { buf, mime };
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

    listOAuthKeys: (): OAuthApiKeyEntry[] => (data.oauthKeys || []).map(sanitizeOAuthKey),
    listOAuthKeysInternal: (): StoredOAuthApiKeyEntry[] => data.oauthKeys || [],
    findOAuthKeysByPrefix: (prefix: string): StoredOAuthApiKeyEntry[] =>
      (oauthKeysByPrefix.get(prefix) || []).filter((k) => k.enabled && k.secretHash),
    async upsertOAuthKey(entry: StoredOAuthApiKeyEntry): Promise<OAuthApiKeyEntry> {
      if (!Array.isArray(data.oauthKeys)) data.oauthKeys = [];
      const idx = data.oauthKeys.findIndex((k) => k.id === entry.id);
      if (idx >= 0) {
        const prev = data.oauthKeys[idx];
        data.oauthKeys[idx] = {
          ...prev,
          ...entry,
          keyPrefix: entry.keyPrefix ?? prev.keyPrefix,
          secretHash: entry.secretHash ?? prev.secretHash,
        };
      } else {
        data.oauthKeys.push(entry);
      }
      rebuildOAuthKeyIndex();
      await persist();
      return sanitizeOAuthKey(idx >= 0 ? data.oauthKeys[idx] : data.oauthKeys[data.oauthKeys.length - 1]);
    },
    async touchOAuthKeyUsage(id: string): Promise<void> {
      const item = (data.oauthKeys || []).find((k) => k.id === id);
      if (!item) return;
      item.lastUsedAt = Date.now();
      await persist();
    },
    async deleteOAuthKey(id: string): Promise<void> {
      data.oauthKeys = (data.oauthKeys || []).filter((k) => k.id !== id);
      rebuildOAuthKeyIndex();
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
