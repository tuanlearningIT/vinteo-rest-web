// Atomic JSON persistence store for console data (branding, templates, schedules, addressbook, settings)
import { randomBytes } from 'node:crypto';
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { DEFAULT_BRANDING } from '../../../shared/constants.ts';
import type {
  AddressEntry,
  AddressGroup,
  BrandingConfig,
  ScheduleItem,
  TemplateItem,
} from '../types/server.ts';

interface StorePayload {
  branding: BrandingConfig;
  templates: TemplateItem[];
  schedules: ScheduleItem[];
  addressGroups: AddressGroup[];
  addressEntries: AddressEntry[];
  settings: { defaultProtocol: string; autoReconnect: boolean };
}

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
      const idx = data.addressGroups.findIndex((x) => x.id === g.id);
      if (idx >= 0) data.addressGroups[idx] = { ...data.addressGroups[idx], ...g };
      else data.addressGroups.push(g);
      await persist();
      return idx >= 0 ? data.addressGroups[idx] : data.addressGroups[data.addressGroups.length - 1];
    },
    async deleteAddressGroup(id: string): Promise<void> {
      data.addressGroups = data.addressGroups.filter((x) => x.id !== id);
      data.addressEntries = data.addressEntries.map((e) => (e.groupId === id ? { ...e, groupId: null } : e));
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
    flush: () => writeChain,
  };
}

export type JsonStore = Awaited<ReturnType<typeof createJsonStore>>;
