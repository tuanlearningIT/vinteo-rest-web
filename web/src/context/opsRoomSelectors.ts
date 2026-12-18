// Split Context definitions & useSyncExternalStore selectors (đồng bộ kiến trúc pexip-rest-web)
import { createContext, useContext, useSyncExternalStore } from 'react';
import type {
  AlertItem,
  AuthUser,
  BrandingConfig,
  ConferenceDetail,
  ConferenceGroupNode,
  ConferenceSummary,
  DirectoryEntry,
  McuInfo,
  Permission,
  SharedAddressbook,
  TemplateItem,
  VinteoLicenseSummary,
} from '@/types/vinteo';

// 1. Auth & Branding Context
export interface OpsAuthContextValue {
  booting: boolean;
  user: AuthUser | null;
  hasPerm: (perm: Permission) => boolean;
  branding: BrandingConfig;
  setBrandingLocal: (b: BrandingConfig) => void;
  login: (username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  clearMustChangePassword: () => void;
}

// 2. Infrastructure (MCUs & License Telemetry) Context
export interface OpsInfraContextValue {
  mcus: McuInfo[];
  selectedMcu: string;
  setSelectedMcu: (id: string) => void;
  activeMcu: McuInfo | null;
  busy: boolean;
  portUsed: number;
  portTotal: number;
  licenseSummary: VinteoLicenseSummary | null;
  refreshAll: () => Promise<void>;
  refreshMcuData: (force?: boolean) => Promise<void>;
}

// 3. Alerts & SSE Status Context
export interface OpsAlertsContextValue {
  online: boolean;
  alerts: AlertItem[];
  unreadAlerts: number;
  say: (text: string, level?: 'info' | 'warn' | 'error') => void;
  run: <T>(label: string, fn: () => Promise<T>) => Promise<T | null>;
  markAlertsRead: () => void;
  clearAlerts: () => void;
}

// 4. Directory, Groups, Shared Addressbook & Templates Context
export interface OpsDirectoryContextValue {
  directory: DirectoryEntry[];
  groups: ConferenceGroupNode[];
  sharedAb: SharedAddressbook;
  templates: TemplateItem[];
  refreshGroups: () => Promise<void>;
  refreshDirectory: (force?: boolean) => Promise<void>;
  refreshAddressbook: () => Promise<void>;
}

// 5. High-Frequency Realtime Room Store (useSyncExternalStore)
export interface RoomStoreSnapshot {
  confsByMcu: Record<string, ConferenceSummary[]>;
  detailByKey: Record<string, ConferenceDetail | null>;
}

export interface OpsRoomStore {
  subscribe: (listener: () => void) => () => void;
  getSnapshot: () => RoomStoreSnapshot;
  setWatch: (mcuId: string, confId: string) => void;
  refreshDetail: (mcuId: string, confId: string) => Promise<void>;
  scheduleRefreshDetail: (mcuId: string, confId: string, delayMs?: number) => void;
  patchDetail: (
    mcuId: string,
    confId: string,
    updater: (cur: ConferenceDetail) => ConferenceDetail,
    guardMs?: number
  ) => void;
}

export const OpsAuthContext = createContext<OpsAuthContextValue | null>(null);
export const OpsInfraContext = createContext<OpsInfraContextValue | null>(null);
export const OpsAlertsContext = createContext<OpsAlertsContextValue | null>(null);
export const OpsDirectoryContext = createContext<OpsDirectoryContextValue | null>(null);
export const OpsRoomStoreContext = createContext<OpsRoomStore | null>(null);

export function useOpsAuth(): OpsAuthContextValue {
  const v = useContext(OpsAuthContext);
  if (!v) throw new Error('useOpsAuth must be used inside OpsBackendProvider');
  return v;
}

export function useOpsInfra(): OpsInfraContextValue {
  const v = useContext(OpsInfraContext);
  if (!v) throw new Error('useOpsInfra must be used inside OpsBackendProvider');
  return v;
}

export function useOpsAlerts(): OpsAlertsContextValue {
  const v = useContext(OpsAlertsContext);
  if (!v) throw new Error('useOpsAlerts must be used inside OpsBackendProvider');
  return v;
}

export function useOpsDirectory(): OpsDirectoryContextValue {
  const v = useContext(OpsDirectoryContext);
  if (!v) throw new Error('useOpsDirectory must be used inside OpsBackendProvider');
  return v;
}

export function useOpsRoomStore(): OpsRoomStore {
  const v = useContext(OpsRoomStoreContext);
  if (!v) throw new Error('useOpsRoomStore must be used inside OpsBackendProvider');
  return v;
}

const EMPTY_CONFS: ConferenceSummary[] = [];

export function useConferencesForMcu(mcuId: string): ConferenceSummary[] {
  const store = useOpsRoomStore();
  return useSyncExternalStore(
    store.subscribe,
    () => (mcuId ? store.getSnapshot().confsByMcu[mcuId] ?? EMPTY_CONFS : EMPTY_CONFS)
  );
}

export function useConferenceDetail(mcuId: string, confId: string): ConferenceDetail | null {
  const store = useOpsRoomStore();
  const key = mcuId && confId ? `${mcuId}:${confId}` : '';
  return useSyncExternalStore(
    store.subscribe,
    () => (key ? store.getSnapshot().detailByKey[key] ?? null : null)
  );
}
