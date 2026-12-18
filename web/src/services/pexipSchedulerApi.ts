import { i18n } from '@/i18n';
import { opsApi } from '@/services/opsApi';
import type {
  CalendarSettings,
  EndpointResource,
  PexipMeetingEvent,
  PexipSystemLocation,
  RoomLifecycleStatus,
  VmrResource,
} from '@/types/pexipCalendar';
import {
  MOSAICS,
  type AddressEntry,
  type ConferenceSummary,
  type DirectoryEntry,
  type ScheduleItem,
} from '@/types/vinteo';
import { MS_PER_MINUTE } from '@/utils/dateGrid';

export function getPexipMeetDomain(): string {
  if (typeof window !== 'undefined' && window.location.hostname) {
    return window.location.hostname;
  }
  return '';
}

export const DYNAMIC_POOL_VMR_ID = 'vmr-dynamic-pool';

export const VMR_COLOR_PALETTE = [
  '#0284c7',
  '#0d9488',
  '#7c3aed',
  '#e11d48',
  '#2563eb',
  '#059669',
  '#4f46e5',
  '#0891b2',
] as const;

export const EVENT_COLOR_PALETTE = [
  ...VMR_COLOR_PALETTE,
  '#be123c',
  '#ea580c',
  '#ca8a04',
  '#16a34a',
  '#14b8a6',
  '#6366f1',
  '#a855f7',
  '#64748b',
] as const;

export const PEXIP_SYSTEM_LOCATIONS: readonly PexipSystemLocation[] = ['Default'];

export const DEFAULT_CALENDAR_SETTINGS: CalendarSettings = {
  timezone: 'Asia/Ho_Chi_Minh',
  secondaryTimezone: '',
  weekStartsOn: 1,
  use24Hour: true,
  defaultEarlyJoinMinutes: 10,
  bufferMinutes: 5,
  showWeekends: true,
  showCancelled: false,
};

export const DYNAMIC_POOL_VMR: VmrResource = {
  id: DYNAMIC_POOL_VMR_ID,
  name: 'Dynamic Conference Pool',
  alias: 'dyn-*',
  type: 'dynamic_pool',
  color: '#d97706',
  liveStatus: 'idle',
  activeParticipants: 0,
  systemLocation: 'Default',
  defaultLayout: '105',
  maxBandwidthKbps: 2048,
  description: '',
};

export function getDynamicPoolVmr(): VmrResource {
  return {
    ...DYNAMIC_POOL_VMR,
    name: i18n.t('calendar.schedulerApi.dynamicPoolName'),
    description: i18n.t('calendar.schedulerApi.dynamicPoolDesc'),
  };
}

export const INITIAL_VMR_RESOURCES: VmrResource[] = [DYNAMIC_POOL_VMR];
export const INITIAL_ENDPOINT_RESOURCES: EndpointResource[] = [];

const STORAGE_SETTINGS_KEY = 'vinteo_calendar_settings_v1';
const STORAGE_EVENT_META_KEY = 'vinteo_calendar_event_meta_v1';
const STORAGE_VMR_PREFS_KEY = 'vinteo_calendar_vmr_prefs_v1';

type EventUiMeta = Pick<
  PexipMeetingEvent,
  | 'allDay'
  | 'timezone'
  | 'vmrMode'
  | 'vmrId'
  | 'vmrName'
  | 'endpointIds'
  | 'participants'
  | 'color'
  | 'lifecycle'
  | 'recurrence'
  | 'excludedDates'
  | 'extendedMinutes'
  | 'manualOpenedAt'
  | 'seriesId'
  | 'cancelled'
  | 'autoRecord'
> & {
  systemLocation?: PexipMeetingEvent['vmrConfig']['systemLocation'];
  maxBandwidthKbps?: number;
};

function readJson<T>(key: string): T | null {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota errors
  }
}

export function generateRandomPin(digits: 4 | 5 | 6 = 5): string {
  const min = 10 ** (digits - 1);
  const max = 10 ** digits - 1;
  return String(Math.floor(min + Math.random() * (max - min + 1)));
}

export function generateDynamicVmrAlias(): string {
  const suffix = Math.floor(1000 + Math.random() * 9000);
  return `vinteo-${suffix}`;
}

export function extractCoreAlias(raw: string): string {
  const s = (raw || '').trim().toLowerCase();
  if (!s) return '';
  const noScheme = s.replace(/^(?:sip|h323|sips):/i, '');
  return noScheme.split('@')[0] || noScheme;
}

export function buildConnectionDetails(ev: PexipMeetingEvent) {
  const alias = ev.vmrAlias || '—';
  const domain = getPexipMeetDomain();
  const sipUri = alias.includes('@') ? alias : domain ? `${alias}@${domain}` : alias;
  return {
    alias,
    sipUri,
    h323Alias: alias,
    webrtcUrl: domain ? `https://${domain}/conference/${encodeURIComponent(alias)}` : '',
    hostPin: ev.vmrConfig?.hostPin || '',
    guestPin: ev.vmrConfig?.guestPin || '',
  };
}

export function computeLiveRoomStatus(
  ev: PexipMeetingEvent,
  confsOrNowMs: ConferenceSummary[] | number,
  maybeNowMs?: number,
): { status: RoomLifecycleStatus; liveParticipantCount: number } {
  const confs = Array.isArray(confsOrNowMs) ? confsOrNowMs : [];
  const nowMs = typeof confsOrNowMs === 'number' ? confsOrNowMs : (maybeNowMs ?? Date.now());
  if (ev.cancelled) return { status: 'cancelled', liveParticipantCount: 0 };
  const core = extractCoreAlias(ev.vmrAlias);
  const matched = confs.find(
    (c) =>
      extractCoreAlias(String(c.number || c.id)) === core ||
      String(c.id) === ev.vmrId,
  );
  const liveCount = matched?.onlineCount ?? matched?.participantsOnline ?? 0;
  if (matched?.active) {
    return { status: 'live', liveParticipantCount: liveCount };
  }
  const effectiveEnd = ev.endAt + (ev.extendedMinutes ?? 0) * MS_PER_MINUTE;
  if (nowMs > effectiveEnd) {
    return { status: 'ended', liveParticipantCount: 0 };
  }
  const openBeforeMs = (ev.lifecycle?.autoOpenBeforeMinutes ?? 10) * MS_PER_MINUTE;
  if (ev.manualOpenedAt || nowMs >= ev.startAt - openBeforeMs) {
    return { status: 'ready', liveParticipantCount: liveCount };
  }
  return { status: 'scheduled', liveParticipantCount: 0 };
}

function buildRealEndpoints(addressEntries: AddressEntry[], directory: DirectoryEntry[]): EndpointResource[] {
  const out: EndpointResource[] = [];
  const seen = new Set<string>();

  for (const e of addressEntries) {
    const addr = String(e.address || '').trim();
    if (!addr || seen.has(addr)) continue;
    seen.add(addr);
    out.push({
      id: `ab:${e.id}`,
      name: e.name || addr,
      address: addr,
      protocol: e.protocol === 'H323' ? 'h323' : 'sip',
      roomLocation: i18n.t('calendar.schedulerApi.sharedDirectory'),
      color: VMR_COLOR_PALETTE[out.length % VMR_COLOR_PALETTE.length],
      online: false,
    });
  }

  for (const d of directory) {
    const addr = String(d.number || '').trim();
    if (!addr || seen.has(addr)) continue;
    seen.add(addr);
    out.push({
      id: `dir:${addr}`,
      name: d.name || addr,
      address: addr,
      protocol: d.protocol === 'H323' ? 'h323' : 'sip',
      roomLocation: d.org || 'Vinteo MCU',
      color: VMR_COLOR_PALETTE[out.length % VMR_COLOR_PALETTE.length],
      online: Boolean(d.online),
    });
  }

  return out;
}

function buildRealVmrs(
  confs: ConferenceSummary[],
  vmrPrefs: Record<string, Partial<VmrResource>>,
): VmrResource[] {
  const statics: VmrResource[] = confs.map((c, idx) => {
    const id = String(c.id);
    const alias = String(c.number || c.id);
    const pref = vmrPrefs[id] || {};
    const liveCount = c.onlineCount ?? c.participantsOnline ?? 0;
    const layout = c.layout && MOSAICS[c.layout] ? c.layout : '105';
    return {
      id,
      name: c.name || i18n.t('calendar.schedulerApi.roomFallbackName', { alias }),
      alias,
      type: 'static',
      color: pref.color || VMR_COLOR_PALETTE[idx % VMR_COLOR_PALETTE.length],
      liveStatus: c.active ? 'live' : 'idle',
      activeParticipants: liveCount,
      systemLocation: 'Default',
      defaultLayout: pref.defaultLayout || layout,
      maxBandwidthKbps: pref.maxBandwidthKbps || c.anonymousBandwidth || c.maxBandwidthTx || 2048,
      description: i18n.t('calendar.schedulerApi.roomFallbackDesc', { alias }),
    };
  });
  return [getDynamicPoolVmr(), ...statics];
}

function mapScheduleStatus(st?: string): RoomLifecycleStatus {
  if (st === 'running') return 'live';
  if (st === 'completed' || st === 'done') return 'ended';
  if (st === 'cancelled') return 'cancelled';
  return 'scheduled';
}

function mapScheduledToEvent(
  s: ScheduleItem,
  vmrs: VmrResource[],
  endpoints: EndpointResource[],
  metaMap: Record<string, EventUiMeta>,
): PexipMeetingEvent {
  const meta = metaMap[s.id];
  const startAt = new Date(s.startAt).getTime() || Date.now();
  const endAt = s.endAt ? new Date(s.endAt).getTime() : startAt + 60 * MS_PER_MINUTE;
  const matchedVmr = vmrs.find((v) => v.id === s.conf || v.alias === s.conf);
  const vmrId = meta?.vmrId || matchedVmr?.id || DYNAMIC_POOL_VMR_ID;
  const vmrAlias = s.conf || matchedVmr?.alias || '';
  const vmrName = meta?.vmrName || matchedVmr?.name || i18n.t('calendar.schedulerApi.roomFallbackName', { alias: vmrAlias || s.id });

  const endpointIds: string[] = meta?.endpointIds?.length
    ? meta.endpointIds
    : (s.participants || [])
        .map((p) => {
          const targetAddr = p.address || p.number || '';
          const ep = endpoints.find((e) => e.address === targetAddr);
          return ep?.id || '';
        })
        .filter(Boolean);

  const autoDialoutTargets = (s.participants || []).map((p, idx) => ({
    id: `dt-${idx}`,
    address: p.address || p.number || '',
    protocol: (p.protocol === 'H323' ? 'h323' : 'sip') as 'sip' | 'h323',
    displayName: p.address || p.number || '',
  }));

  return {
    id: s.id,
    seriesId: meta?.seriesId,
    title: s.title || i18n.t('calendar.schedulerApi.meetingFallbackTitle'),
    description: '',
    startAt,
    endAt,
    allDay: meta?.allDay ?? false,
    timezone: meta?.timezone || 'Asia/Ho_Chi_Minh',
    vmrMode: meta?.vmrMode || (matchedVmr && matchedVmr.type === 'static' ? 'static' : 'dynamic'),
    vmrId,
    vmrAlias,
    vmrName,
    endpointIds,
    host: '',
    participants: meta?.participants || (s.participants || []).map((p) => p.address || p.number || '').filter(Boolean),
    color: meta?.color || matchedVmr?.color || VMR_COLOR_PALETTE[0],
    status: meta?.cancelled ? 'cancelled' : mapScheduleStatus(s.status),
    liveParticipantCount: matchedVmr?.activeParticipants ?? 0,
    lifecycle: meta?.lifecycle ?? {
      autoOpenBeforeMinutes: 10,
      autoCloseAfterMinutes: 15,
      keepOpenWhileActive: true,
      lobbyEnabled: false,
    },
    vmrConfig: {
      hostPin: '',
      guestPin: '',
      defaultLayout: s.mosaic || matchedVmr?.defaultLayout || '105',
      systemLocation: meta?.systemLocation || 'Default',
      maxBandwidthKbps: meta?.maxBandwidthKbps || matchedVmr?.maxBandwidthKbps || 2048,
      autoDialoutTargets,
    },
    recurrence: meta?.recurrence ?? { frequency: 'none', interval: 1 },
    excludedDates: meta?.excludedDates,
    manualOpenedAt: meta?.manualOpenedAt,
    extendedMinutes: meta?.extendedMinutes,
    cancelled: meta?.cancelled ?? false,
    templateId: s.templateId,
    bannerText: s.banner,
    autoRecord: s.autoRecord ?? meta?.autoRecord ?? false,
  };
}

function saveEventMeta(id: string, draft: Omit<PexipMeetingEvent, 'id' | 'status' | 'liveParticipantCount'>): Record<string, EventUiMeta> {
  const map = readJson<Record<string, EventUiMeta>>(STORAGE_EVENT_META_KEY) ?? {};
  map[id] = {
    allDay: draft.allDay,
    timezone: draft.timezone,
    vmrMode: draft.vmrMode,
    vmrId: draft.vmrId,
    vmrName: draft.vmrName,
    endpointIds: draft.endpointIds,
    participants: draft.participants,
    color: draft.color,
    lifecycle: draft.lifecycle,
    recurrence: draft.recurrence,
    excludedDates: draft.excludedDates,
    extendedMinutes: draft.extendedMinutes,
    manualOpenedAt: draft.manualOpenedAt,
    seriesId: draft.seriesId,
    cancelled: draft.cancelled,
    autoRecord: draft.autoRecord ?? false,
    systemLocation: draft.vmrConfig?.systemLocation,
    maxBandwidthKbps: draft.vmrConfig?.maxBandwidthKbps,
  };
  writeJson(STORAGE_EVENT_META_KEY, map);
  return map;
}

export interface PexipSchedulerSnapshot {
  events: PexipMeetingEvent[];
  vmrs: VmrResource[];
  endpoints: EndpointResource[];
  systemLocations: PexipSystemLocation[];
}

export const pexipSchedulerApi = {
  async loadSnapshot(params: {
    backendOnline: boolean;
    mcuId: string;
    addressEntries: AddressEntry[];
    directory: DirectoryEntry[];
    conferences: ConferenceSummary[];
    schedules?: ScheduleItem[];
  }): Promise<PexipSchedulerSnapshot> {
    const vmrPrefs = readJson<Record<string, Partial<VmrResource>>>(STORAGE_VMR_PREFS_KEY) ?? {};
    const endpoints = buildRealEndpoints(params.addressEntries, params.directory);
    const vmrs = buildRealVmrs(params.conferences, vmrPrefs);

    if (!params.backendOnline) {
      return {
        events: [],
        vmrs,
        endpoints,
        systemLocations: [...PEXIP_SYSTEM_LOCATIONS],
      };
    }

    const schedules =
      params.schedules !== undefined
        ? params.schedules
        : await opsApi.schedules().catch(() => [] as ScheduleItem[]);

    const events = this.mapSchedulesToEvents(schedules, vmrs, endpoints);
    return {
      events,
      vmrs,
      endpoints,
      systemLocations: [...PEXIP_SYSTEM_LOCATIONS],
    };
  },

  mapSchedulesToEvents(
    schedules: ScheduleItem[],
    vmrs: VmrResource[],
    endpoints: EndpointResource[],
  ): PexipMeetingEvent[] {
    const metaMap = readJson<Record<string, EventUiMeta>>(STORAGE_EVENT_META_KEY) ?? {};
    return schedules.map((s) => mapScheduledToEvent(s, vmrs, endpoints, metaMap));
  },

  async saveSchedule(
    draft: Omit<PexipMeetingEvent, 'id' | 'status' | 'liveParticipantCount'>,
    vmrs: VmrResource[],
    endpoints: EndpointResource[],
    existingId?: string,
    mcuId = 'vinteo-1',
  ): Promise<PexipMeetingEvent> {
    const epTargets = draft.endpointIds
      .map((eid) => endpoints.find((e) => e.id === eid))
      .filter((e): e is EndpointResource => Boolean(e))
      .map((e) => ({
        kind: (e.id.startsWith('dir:') ? 'account' : 'address') as 'account' | 'address',
        number: e.id.startsWith('dir:') ? e.address : undefined,
        address: e.address,
        protocol: (e.protocol === 'h323' ? 'H323' : 'SIP') as 'SIP' | 'H323',
        label: e.name,
      }));

    const extraTargets = (draft.vmrConfig?.autoDialoutTargets || [])
      .filter((t) => Boolean(t.address?.trim()) && !epTargets.some((ep) => ep.address === t.address.trim()))
      .map((t) => ({
        kind: 'address' as const,
        address: t.address.trim(),
        protocol: (t.protocol === 'h323' ? 'H323' : 'SIP') as 'SIP' | 'H323',
        label: t.displayName || t.address.trim(),
      }));

    const payload: Partial<ScheduleItem> = {
      ...(existingId ? { id: existingId } : {}),
      title: draft.title.trim(),
      mcu: mcuId,
      conf: draft.vmrAlias || draft.vmrId,
      templateId: draft.templateId || undefined,
      startAt: new Date(draft.startAt).toISOString(),
      endAt: new Date(draft.endAt).toISOString(),
      mosaic: draft.vmrConfig?.defaultLayout || undefined,
      banner: draft.bannerText || undefined,
      autoRecord: Boolean(draft.autoRecord),
      autoEnd: draft.lifecycle?.autoCloseAfterMinutes ? draft.lifecycle.autoCloseAfterMinutes > 0 : false,
      participants: [...epTargets, ...extraTargets],
    };

    const saved = await opsApi.createSchedule(payload);
    const metaMap = saveEventMeta(saved.id, draft);
    return mapScheduledToEvent(saved, vmrs, endpoints, metaMap);
  },

  async deleteSchedule(id: string): Promise<void> {
    await opsApi.deleteSchedule(id);
    const metaMap = readJson<Record<string, EventUiMeta>>(STORAGE_EVENT_META_KEY) ?? {};
    if (metaMap[id]) {
      delete metaMap[id];
      writeJson(STORAGE_EVENT_META_KEY, metaMap);
    }
  },

  async runScheduleNow(id: string): Promise<void> {
    await opsApi.runScheduleNow(id);
  },

  saveVmrPreference(vmrId: string, patch: Partial<VmrResource>): void {
    const prefs = readJson<Record<string, Partial<VmrResource>>>(STORAGE_VMR_PREFS_KEY) ?? {};
    prefs[vmrId] = { ...(prefs[vmrId] ?? {}), ...patch };
    writeJson(STORAGE_VMR_PREFS_KEY, prefs);
  },

  updateEventColor(eventId: string, color: string): void {
    const map = readJson<Record<string, EventUiMeta>>(STORAGE_EVENT_META_KEY) ?? {};
    if (map[eventId]) {
      map[eventId] = { ...map[eventId], color };
      writeJson(STORAGE_EVENT_META_KEY, map);
    }
  },

  loadSettings(): CalendarSettings {
    const saved = readJson<Partial<CalendarSettings>>(STORAGE_SETTINGS_KEY);
    return { ...DEFAULT_CALENDAR_SETTINGS, ...(saved ?? {}) };
  },

  saveSettings(settings: CalendarSettings): void {
    writeJson(STORAGE_SETTINGS_KEY, settings);
  },
};
