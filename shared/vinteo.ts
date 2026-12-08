// Single Source of Truth: Vinteo Domain & API DTOs (dùng chung Frontend & Backend)

export type ThemeMode = 'light' | 'dark';

export type AdminModuleKey =
  | 'recordings'
  | 'schedule'
  | 'addressbook'
  | 'templates'
  | 'conferences'
  | 'audit'
  | 'cdr'
  | 'users'
  | 'branding';

export interface BrandingConfig {
  appName: string;
  subtitle: string;
  org: string;
  accent: string;
  logoUrl: string;
}

export interface McuStatus {
  ok?: boolean | null;
  version?: string | null;
  error?: string | null;
  at?: string | null;
  ts?: number;
}

export interface McuInfo {
  id: string;
  name?: string;
  host?: string;
  vendor?: string;
  kind?: string;
  capabilities?: Record<string, boolean>;
  status?: McuStatus;
  monitor?: { displayName: string };
}

export interface ConferenceSummary {
  id: string;
  number?: string;
  name?: string;
  active?: boolean;
  recording?: boolean;
  webcast?: boolean;
  presentation?: boolean;
  lecturerMode?: boolean;
  layout?: string | null;
  onlineCount?: number;
  totalCount?: number;
  participantsOnline?: number;
  participantsTotal?: number;
  pin?: string | null;
}

export interface ParticipantMedia {
  mic?: boolean;
  camera?: boolean;
  audioOut?: boolean;
  videoOut?: boolean;
}

export interface ParticipantStats {
  videoRx?: string | null;
  videoTx?: string | null;
  rxResolution?: string | null;
  txResolution?: string | null;
  rxFPS?: number | null;
  txFPS?: number | null;
  rxBitrate?: number | null;
  txBitrate?: number | null;
  rxLossPct?: number | null;
  txLossPct?: number | null;
  durationSec?: number | null;
  jitterBuffer?: unknown;
  fps?: number | null;
  bitrate?: number;
  loss?: number;
  content?: { resolution?: string | null; bitrate?: number | null; fps?: number | null; codec?: string | null } | null;
}

export interface ParticipantInfo {
  id: string;
  name?: string;
  online?: boolean;
  protocol?: string | null;
  duration?: number | null;
  speaking?: boolean;
  isLecturer?: boolean;
  isModerator?: boolean;
  isAnonymous?: boolean;
  spectator?: boolean;
  clientType?: string | null;
  presenting?: boolean;
  requestingFloor?: boolean;
  screenshots?: string[];
  media?: ParticipantMedia;
  stats?: ParticipantStats | null;
}

export interface ConferenceLayout {
  mosaic?: string | null;
  cells?: Array<string | null>;
  positions?: Array<string | null>;
  onScreen?: Array<string | null> | null;
}

export interface ConferenceDetail {
  id?: string;
  conference?: ConferenceSummary;
  layout?: ConferenceLayout | null;
  participants?: ParticipantInfo[];
}

export interface DirectoryEntry {
  number: string;
  name?: string;
  protocol?: string | null;
  online?: boolean;
  org?: string;
  email?: string | null;
  source?: string | null;
  ldapInfo?: string | null;
  groups?: unknown[];
  status?: string | number | null;
}

export interface AddressGroup {
  id: string;
  name: string;
}

export interface AddressEntry {
  id: string;
  groupId: string | null;
  name: string;
  address: string;
  protocol: 'SIP' | 'H323';
  note?: string;
}

export interface SharedAddressbook {
  groups: AddressGroup[];
  entries: AddressEntry[];
}

export interface ConferenceGroupNode {
  id: string;
  parentId?: string | null;
  name: string;
  auto?: boolean;
  members: Array<{ mcu: string; number: string }>;
  children?: ConferenceGroupNode[];
}

export interface TemplateParticipantTarget {
  number?: string;
  address?: string;
  protocol?: string;
}

export interface TemplateItem {
  id: string;
  name: string;
  mcu?: string;
  conf?: string;
  mosaic?: string;
  banner?: string;
  autoRecord?: boolean;
  participants?: TemplateParticipantTarget[];
  createdAt?: number;
  updatedAt?: number;
}

export type ScheduleStatus = 'pending' | 'running' | 'completed' | 'missed' | 'error';

export interface ScheduleItem {
  id: string;
  title: string;
  mcu: string;
  conf: string;
  templateId?: string;
  startAt: string;
  endAt?: string;
  mosaic?: string;
  banner?: string;
  autoRecord?: boolean;
  autoEnd?: boolean;
  status?: ScheduleStatus;
  lastError?: string | null;
  startedAt?: number;
  endedAt?: number;
  participants?: TemplateParticipantTarget[];
  createdAt?: number;
  updatedAt?: number;
}

export interface AuditLogEntry {
  ts: number;
  user: string;
  action: string;
  mcu?: string | null;
  conf?: string | null;
  detail?: unknown;
  ok?: boolean;
  error?: string | null;
}

export interface RecordingItem {
  id?: string | number;
  name?: string;
  conference?: string;
  file?: string;
  size?: number;
  duration?: number;
  date?: string;
  createdAt?: string | number;
  url?: string;
  [key: string]: unknown;
}

export interface CdrRecord {
  id?: string | number;
  conference?: string;
  number?: string;
  name?: string;
  protocol?: string;
  startTime?: string;
  endTime?: string;
  duration?: number;
  status?: string;
  [key: string]: unknown;
}

export interface AlertItem {
  id: string;
  ts: number;
  level: 'info' | 'warn' | 'error';
  text: string;
}

export interface VinteoLicenseBucket {
  key: 'fullHd' | 'hd' | 'sd' | 'webRtc720' | 'spectator';
  label: string;
  used: number;
  total: number;
}

export interface VinteoLicenseSummary {
  type: string;
  buckets: VinteoLicenseBucket[];
  totalUsed: number;
  totalLimit: number;
  onlineParticipants: number;
  updatedAt: number;
}

export type DragPayload =
  | { kind: 'participant'; id: string; conf: string; label?: string }
  | { kind: 'account'; number: string; label?: string }
  | { kind: 'address'; address: string; protocol?: string; label?: string }
  | { kind: 'cell'; index: number; label?: string }
  | { kind: 'group'; id: string; label?: string }
  | {
      kind: 'folder';
      items: Array<{ kind: 'account' | 'address'; number?: string; address: string; protocol?: string; label?: string }>;
      label?: string;
    };
