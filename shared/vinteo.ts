// Single Source of Truth: Vinteo Domain & API DTOs (dùng chung Frontend & Backend)

export type ThemeMode = 'light' | 'dark';

export type AdminModuleKey =
  | 'users'
  | 'addressbook'
  | 'schedule'
  | 'recordings'
  | 'cdr'
  | 'audit'
  | 'security-logs'
  | 'developer-logs'
  | 'system-status'
  | 'gateways'
  | 'licenses'
  | 'settings'
  | 'webhooks'
  | 'oauth-keys'
  | 'templates'
  | 'conferences'
  | 'branding';

export interface BrandingConfig {
  appName: string;
  subtitle: string;
  org: string;
  accent: string;
  logoUrl: string;
  backgroundUrl?: string;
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
  baseUrl?: string;
  vendor?: string;
  kind?: string;
  capabilities?: Record<string, boolean>;
  status?: McuStatus;
  monitor?: { displayName: string };
}

export interface ConferenceMediaConfig {
  anonymousBandwidth?: number;
  anonymousResolution?: string;
  anonymousFPS?: number;
  micOff?: boolean;
  reCall?: boolean;
  displayWatermark?: boolean;
  showSelfVideo?: boolean;
  recordingIndication?: boolean;
  autoLayout?: boolean;
  cropVideo?: boolean;
}

export interface ConferenceSummary {
  id: string;
  number?: string;
  name?: string;
  active?: boolean;
  locked?: boolean;
  openConference?: boolean;
  allowAnonymousCalls?: boolean;
  muteGuests?: boolean;
  recording?: boolean;
  presentation?: boolean;
  lecturerMode?: boolean;
  layout?: string | null;
  onlineCount?: number;
  totalCount?: number;
  participantsOnline?: number;
  participantsTotal?: number;
  pin?: string | null;
  anonymousBandwidth?: number;
  anonymousResolution?: string;
  anonymousFPS?: number;
  micOff?: boolean;
  reCall?: boolean;
  displayWatermark?: boolean;
  showSelfVideo?: boolean;
  recordingIndication?: boolean;
  autoLayout?: boolean;
  cropVideo?: boolean;
  // Legacy optional fields kept for backward compatibility
  audioChannels?: number;
  maxBandwidthTx?: number;
  maxBandwidthRx?: number;
  imageOverlay?: {
    enabled?: boolean;
    text?: string;
    position?: 'top' | 'bottom' | 'top-left' | 'bottom-left';
    bgColor?: string;
    textColor?: string;
  };
}

export interface ParticipantMedia {
  mic?: boolean;
  micBlocked?: boolean;
  camera?: boolean;
  audioOut?: boolean;
  videoOut?: boolean;
}

export interface ParticipantStats {
  videoRx?: string | null;
  videoTx?: string | null;
  videoCodec?: string | null;
  audioCodec?: string | null;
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
  jitterMs?: number | null;
  channel?: string | null;
  fps?: number | null;
  bitrate?: number;
  loss?: number;
  content?: { resolution?: string | null; bitrate?: number | null; fps?: number | null; codec?: string | null } | null;
}

export interface ParticipantInfo {
  id: string;
  name?: string;
  watermark?: string;
  online?: boolean;
  hidden?: boolean;
  protocol?: string | null;
  duration?: number | null;
  speaking?: boolean;
  isLecturer?: boolean;
  isModerator?: boolean;
  role?: 'chair' | 'participant';
  isAnonymous?: boolean;
  spectator?: boolean;
  clientType?: string | null;
  presenting?: boolean;
  requestingFloor?: boolean;
  requestWordTs?: number | null;
  screenshots?: string[];
  media?: ParticipantMedia;
  stats?: ParticipantStats | null;
}

export interface ParticipantSettings {
  txBandwidth?: number;
  rxBandwidth?: number;
  txResolution?: string;
  rxResolution?: string;
  txFPS?: number;
  rxFPS?: number;
  inVolume?: number;
  outVolume?: number;
  watermark?: string;
}

export interface PersonalLayoutConfig {
  layout?: string | null;
  mosaic?: string | null;
  cells?: Array<string | null>;
  positions?: Array<string | null>;
  lecturerFlags?: number[];
  hideSelf?: boolean;
  onScreen?: Array<string | null> | null;
}

export interface ConferenceAudioChannelItem {
  id: string;
  name: string;
  code?: string;
  language?: string;
  interpreter?: string;
  enabled?: boolean;
}

export interface ConferenceAudioChannels {
  enabled: boolean;
  channels: ConferenceAudioChannelItem[];
}

export interface ParticipantAudioChannels {
  listenChannel?: string | null;
  speakChannel?: string | null;
  availableChannels?: ConferenceAudioChannelItem[];
}

export interface RecordingConfig {
  resolution?: string;
  bandwidth?: number;
  onlyAudio?: boolean;
  recordProtocols?: boolean;
  // Legacy optional fields kept for backward compatibility
  fps?: number;
  bitrate?: number;
  layout?: string;
  autoRecord?: boolean;
  includePresentation?: boolean;
  recordAudioOnly?: boolean;
  prefix?: string;
}

export interface RecordingConversionFormat {
  id?: string;
  format?: string;
  name?: string;
  description?: string;
  extension?: string;
  requiresVideoStream?: boolean;
}

export interface RecordingConversionItem {
  id: string;
  recordingId?: string;
  format?: string;
  extension?: string;
  resolution?: string;
  status?: string | number;
  progress?: number;
  conversionPercentage?: number;
  createdAt?: string | number;
  fileSize?: number;
  downloadLink?: string | null;
}

export interface RecordingConversionsPayload {
  conversions: RecordingConversionItem[];
  availableFormats: RecordingConversionFormat[];
}

export interface RecordingProtocolItem {
  id: string;
  recordingId?: string;
  name?: string;
  channel?: string;
  description?: string;
  type?: string;
  startedAt?: string | number;
  createdAt?: string | number;
  fileSize?: number;
  size?: number;
  downloadLink?: string;
}

export interface ConferenceModeratorConfig {
  conference?: string;
  moderator?: string | null;
  moderators?: string[];
  allowSelfModerate?: boolean;
}

export interface ConferenceChatMessage {
  id: string;
  sender?: string;
  senderName?: string;
  text?: string;
  message?: string;
  timestamp?: number | string;
  createdAt?: number | string;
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

export interface SseConferenceDeltaEvent {
  id: string;
  mcu: string;
  conf: string;
  seq: number;
  added?: ParticipantInfo[];
  updated?: ParticipantInfo[];
  removed?: string[];
  order?: string[];
  conference?: ConferenceSummary;
  layout?: ConferenceLayout | null;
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

export interface VinteoAccountItem {
  number: string;
  description?: string;
  name?: string;
  type?: string;
  email?: string;
  source?: string;
  ldapInfo?: string;
  groups?: Array<string | number>;
  bandwidth?: number;
  online?: boolean;
  status?: string | number | null;
}

export interface VinteoAccountGroupItem {
  id: string;
  name: string;
  description?: string;
  accounts?: string[];
  count?: number;
}

export interface VinteoAddressBookItem {
  id: string;
  name: string;
  number: string;
  protocol?: string;
  description?: string;
  group?: string;
  email?: string;
}

export interface VinteoScheduleItem {
  id: string;
  conference: string;
  description?: string;
  title?: string;
  startTime: string;
  endTime?: string;
  repeat?: string;
  daysOfWeek?: number[];
  enabled?: boolean;
  temporary?: boolean;
  mosaic?: string;
  participants?: string[];
}

export interface VinteoUserItem {
  id: string;
  username: string;
  name?: string;
  email?: string;
  role: string;
  enabled?: boolean;
  createdAt?: string | number;
}

export interface VinteoApiKeyItem {
  id: string;
  name: string;
  description?: string;
  prefix?: string;
  token?: string;
  scopes?: string[];
  enabled?: boolean;
  expiresAt?: string | null;
  createdAt?: string | number;
}

export interface AddressGroup {
  id: string;
  name: string;
  parentId?: string | null;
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
  description?: string;
  conference?: string;
  conferenceNumber?: string;
  file?: string;
  size?: number;
  fileSize?: number;
  duration?: number;
  date?: string;
  createdAt?: string | number;
  url?: string;
  link?: string | null;
  downloadLink?: string | null;
  videoFile?: boolean;
  isProtocol?: boolean;
  hasThumbnail?: boolean;
  [key: string]: unknown;
}

export interface CdrRecord {
  id?: string | number;
  conference?: string;
  conferenceNumber?: string;
  number?: string;
  name?: string;
  callerName?: string;
  callerNumber?: string;
  protocol?: string;
  startTime?: string;
  endTime?: string;
  callDate?: number | string;
  eventDate?: number | string;
  duration?: number;
  status?: string;
  disconnectCause?: string | null;
  hangupCode?: number | string | null;
  txResolution?: string | null;
  rxResolution?: string | null;
  txBitrate?: number | null;
  rxBitrate?: number | null;
  packetsVideoLostTx?: number | null;
  packetsVideoLostRx?: number | null;
  hasByePacket?: boolean;
  [key: string]: unknown;
}

export interface CdrReportItem {
  id: string;
  name?: string;
  format?: string;
  from?: string;
  to?: string;
  status?: string;
  createdAt?: string | number;
  size?: number;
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

export interface VinteoSystemNode {
  id: string;
  name: string;
  host: string;
  role: 'primary' | 'media' | 'edge';
  status: 'online' | 'degraded' | 'offline';
  cpuPct: number;
  memPct: number;
  version?: string;
}

export interface VinteoGateway {
  id: string;
  name: string;
  protocol: 'SIP' | 'H323' | 'WebRTC' | 'RTMP';
  address: string;
  port: number;
  status: 'active' | 'inactive' | 'error';
  enabled?: boolean;
  prefix?: string;
  bandwidth?: number;
  activeCalls: number;
  maxCalls: number;
  tls?: boolean;
}

export interface VinteoSystemStatus {
  mcuId: string;
  cpuPct: number;
  memPct: number;
  diskPct: number | null;
  telemetrySource?: 'console-host' | 'mcu';
  uptimeSec: number;
  version: string;
  nodes: VinteoSystemNode[];
  gatewaysOnline: number;
  gatewaysTotal: number;
  updatedAt: number;
}

export interface VinteoSystemSettings {
  defaultMosaic: string;
  defaultBandwidthKbps: number;
  defaultAudioChannels: number;
  autoRecordNewRooms: boolean;
  webrtcMode: 'client' | 'server';
  sipDomain: string;
  h323Gatekeeper: string;
  ntpServer: string;
  sessionTimeoutMin: number;
}

export interface VinteoWebhookConfig {
  id: string;
  name: string;
  url: string;
  events: string[];
  enabled: boolean;
  secretMasked?: string;
  lastTriggeredAt?: number | null;
  lastStatus?: number | null;
}

export interface VinteoWebhookDaemonStatus {
  running: boolean;
  status?: string;
  queueSize?: number;
  activeSubscribers?: number;
  uptimeSec?: number;
}

export interface VinteoWebhookEventItem {
  id: string;
  subscriberId?: string;
  type: string;
  url?: string;
  status?: number;
  delivered?: boolean;
  createdAt?: string | number;
  error?: string | null;
}

export interface OAuthApiKeyEntry {
  id: string;
  name: string;
  type: 'oauth2' | 'apikey';
  clientId: string;
  prefix?: string;
  scopes: string[];
  enabled: boolean;
  createdAt: number;
  lastUsedAt?: number | null;
}

export interface SecurityLogEntry {
  id: string;
  ts: number;
  actor: string;
  ip: string;
  event: string;
  severity: 'info' | 'warn' | 'critical';
  detail?: string;
}

export interface DeveloperLogEntry {
  id: string;
  ts: number;
  source: 'vinteo-api' | 'webhook' | 'ws' | 'scheduler';
  method: string;
  path: string;
  status: number;
  durationMs: number;
  message?: string;
}

export type DragPayload =
  | { kind: 'participant'; id: string; conf: string; label?: string; sourceIndex?: number }
  | { kind: 'account'; number: string; label?: string }
  | { kind: 'address'; address: string; protocol?: string; label?: string }
  | { kind: 'cell'; index: number; label?: string }
  | { kind: 'group'; id: string; label?: string }
  | {
      kind: 'folder';
      items: Array<{ kind: 'account' | 'address'; number?: string; address: string; protocol?: string; label?: string }>;
      label?: string;
    };
