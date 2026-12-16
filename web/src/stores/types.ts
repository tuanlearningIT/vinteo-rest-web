import type { StateCreator } from 'zustand';
import type {
  AdminModuleKey,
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
  ThemeMode,
  VinteoLicenseSummary,
  VinteoSystemStatus,
} from '@/types/vinteo';

export type WsConnectionStatus = 'connecting' | 'connected' | 'disconnected';
export type RoomDisplayMode = 'list' | 'balanced' | 'stage';
export type RightRailTab = 'directory' | 'templates';

export interface AuthSlice {
  booting: boolean;
  authEnabled: boolean;
  user: AuthUser | null;
  branding: BrandingConfig;
  setBooting: (booting: boolean) => void;
  setAuthConfig: (authEnabled: boolean, branding: BrandingConfig) => void;
  setUser: (user: AuthUser | null) => void;
  setBranding: (branding: BrandingConfig) => void;
  hasPerm: (perm: Permission) => boolean;
}

export interface ClusterSlice {
  wsStatus: WsConnectionStatus;
  mcus: McuInfo[];
  selectedMcu: string;
  confsByMcu: Record<string, ConferenceSummary[]>;
  detailsByKey: Record<string, ConferenceDetail>;
  systemStatusByMcu: Record<string, VinteoSystemStatus>;
  licenseByMcu: Record<string, VinteoLicenseSummary>;
  directory: DirectoryEntry[];
  groups: ConferenceGroupNode[];
  sharedAb: SharedAddressbook;
  templates: TemplateItem[];
  alerts: AlertItem[];
  unreadAlerts: number;
  busy: boolean;
  setWsStatus: (status: WsConnectionStatus) => void;
  setMcus: (mcus: McuInfo[]) => void;
  setSelectedMcu: (mcu: string) => void;
  setConfsForMcu: (mcu: string, confs: ConferenceSummary[]) => void;
  setDetail: (mcu: string, confId: string, detail: ConferenceDetail) => void;
  patchDetail: (mcu: string, confId: string, updater: (cur: ConferenceDetail) => ConferenceDetail) => void;
  setSystemStatus: (mcu: string, status: VinteoSystemStatus) => void;
  setLicenseSummary: (mcu: string, lic: VinteoLicenseSummary) => void;
  setDirectory: (entries: DirectoryEntry[]) => void;
  setGroups: (groups: ConferenceGroupNode[]) => void;
  setSharedAb: (ab: SharedAddressbook) => void;
  setTemplates: (templates: TemplateItem[]) => void;
  pushAlert: (level: AlertItem['level'], text: string) => void;
  markAlertsRead: () => void;
  clearAlerts: () => void;
  setBusy: (busy: boolean) => void;
}

export interface RoomTabsSlice {
  openTabs: string[];
  activeConfId: string;
  displayMode: RoomDisplayMode;
  selectedParticipantIdsByConf: Record<string, string[]>;
  openRoom: (confId: string) => void;
  toggleRoom: (confId: string) => void;
  closeRoom: (confId: string) => void;
  pruneTabs: (validIds: Set<string>) => void;
  resetTabs: () => void;
  setDisplayMode: (mode: RoomDisplayMode) => void;
  setSelectedParticipants: (confId: string, ids: string[]) => void;
}

export interface UiSlice {
  theme: ThemeMode;
  uiZoom: number;
  leftCollapsed: boolean;
  rightOpen: boolean;
  rightRailTab: RightRailTab;
  activeAdminModule: AdminModuleKey | null;
  showChangePw: boolean;
  showCreateConf: boolean;
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
  setUiZoom: (zoom: number) => void;
  setLeftCollapsed: (collapsed: boolean) => void;
  toggleLeftCollapsed: () => void;
  setRightOpen: (open: boolean) => void;
  toggleRightOpen: () => void;
  setRightRailTab: (tab: RightRailTab) => void;
  setActiveAdminModule: (mod: AdminModuleKey | null) => void;
  setShowChangePw: (open: boolean) => void;
  setShowCreateConf: (open: boolean) => void;
}

export type OpsStoreState = AuthSlice & ClusterSlice & RoomTabsSlice & UiSlice;

export type OpsSliceCreator<T> = StateCreator<OpsStoreState, [], [], T>;
