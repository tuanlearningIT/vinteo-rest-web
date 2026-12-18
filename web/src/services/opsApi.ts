// Typed Fetch REST client for Vinteo Console Backend with OpsApiError & global 401 session-expiry event.
import { i18n } from '@/i18n';
import type {
  AddressEntry,
  AddressGroup,
  AuditEntry,
  AuthUser,
  BrandingConfig,
  CdrRecord,
  CdrReportItem,
  ConferenceAudioChannels,
  ConferenceChatMessage,
  ConferenceDetail,
  ConferenceGroupNode,
  ConferenceMediaConfig,
  ConferenceModeratorConfig,
  ConferenceSummary,
  DeveloperLogEntry,
  DirectoryEntry,
  McuInfo,
  OAuthApiKeyEntry,
  ParticipantAudioChannels,
  ParticipantSettings,
  PersonalLayoutConfig,
  RecordingConfig,
  RecordingConversionItem,
  RecordingConversionsPayload,
  RecordingProtocolItem,
  ScheduleItem,
  SecurityLogEntry,
  SharedAddressbook,
  TemplateItem,
  VinteoAccountGroupItem,
  VinteoAccountItem,
  VinteoAddressBookItem,
  VinteoApiKeyItem,
  VinteoGateway,
  VinteoScheduleItem,
  VinteoSystemSettings,
  VinteoSystemStatus,
  VinteoUserItem,
  VinteoWebhookConfig,
  VinteoWebhookDaemonStatus,
  VinteoWebhookEventItem,
} from '@/types/vinteo';

export interface LockConferenceOptions {
  locked?: boolean;
  openConference?: boolean;
  allowAnonymousCalls?: boolean;
  pin?: string | null;
}

export class OpsApiError extends Error {
  status: number;
  details?: unknown;
  constructor(message: string, status: number, details?: unknown) {
    super(message);
    this.name = 'OpsApiError';
    this.status = status;
    this.details = details;
  }
}

export { OpsApiError as ApiError };

interface ReqOptions {
  silentAuth?: boolean;
}

async function req<T = unknown>(method: string, path: string, body?: unknown, opts?: ReqOptions): Promise<T> {
  const headers: Record<string, string> = { 'X-Requested-With': 'XMLHttpRequest' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const r = await fetch(path, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    credentials: 'same-origin',
  });
  const text = await r.text();
  let json: Record<string, unknown> | null = null;
  try {
    json = text ? (JSON.parse(text) as Record<string, unknown>) : null;
  } catch {
    /* non-JSON response */
  }
  if (!r.ok) {
    if (r.status === 401 && !opts?.silentAuth && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('ops:unauthorized'));
    }
    const rawDetails = json?.details;
    const details =
      rawDetails && typeof rawDetails === 'object'
        ? Object.values(rawDetails as Record<string, unknown>).join('; ')
        : rawDetails;
    const message = typeof json?.error === 'string' ? json.error : i18n.t('backend.httpErrorFallback', { status: r.status });
    throw new OpsApiError(message, r.status, details);
  }
  return json as T;
}

const e = encodeURIComponent;
const C = (m: string, c: string) => `/api/mcus/${e(m)}/conferences/${e(c)}`;

export const opsApi = {
  // Auth & RBAC
  authConfig: () =>
    req<{ authEnabled: boolean; branding: BrandingConfig }>('GET', '/api/auth/config', undefined, { silentAuth: true }),
  authMe: () =>
    req<{ authenticated: boolean; user: AuthUser | null }>('GET', '/api/auth/me', undefined, { silentAuth: true }),
  login: (username: string, password: string) =>
    req<{ ok: boolean; user: AuthUser }>('POST', '/api/auth/login', { username, password }, { silentAuth: true }),
  logout: () => req<{ ok: boolean }>('POST', '/api/auth/logout', {}, { silentAuth: true }),
  changePassword: (currentPassword: string, newPassword: string) =>
    req<{ ok: boolean }>('POST', '/api/auth/password', { currentPassword, newPassword }),
  users: () => req<AuthUser[]>('GET', '/api/users'),
  createUser: (u: { username: string; displayName?: string; role: string; password: string }) =>
    req<AuthUser>('POST', '/api/users', u),
  updateUser: (id: string, patch: Record<string, unknown>) =>
    req<AuthUser>('PATCH', `/api/users/${e(id)}`, patch),
  deleteUser: (id: string) => req<{ ok: boolean }>('DELETE', `/api/users/${e(id)}`),

  // Core MCU & Conferences
  mcus: () => req<McuInfo[]>('GET', '/api/mcus'),
  conferences: (m: string, refresh?: boolean) =>
    req<ConferenceSummary[]>('GET', `/api/mcus/${e(m)}/conferences${refresh ? '?refresh=1' : ''}`),
  generatePin: (m: string) =>
    req<{ pin: string }>('GET', `/api/mcus/${e(m)}/conferences/pin`),
  conference: (m: string, c: string) => req<ConferenceDetail>('GET', C(m, c)),
  createConference: (m: string, name: string) =>
    req<ConferenceSummary>('POST', `/api/mcus/${e(m)}/conferences`, { name }),
  createConferenceFull: (m: string, data: { name: string; number?: string; pin?: string }) =>
    req<ConferenceSummary>('POST', `/api/mcus/${e(m)}/conferences`, data),
  updateConference: (m: string, c: string, patch: Record<string, unknown>) =>
    req('PATCH', C(m, c), patch),
  deleteConference: (m: string, c: string) => req('DELETE', C(m, c)),
  start: (m: string, c: string) => req('POST', `${C(m, c)}/start`, {}),
  stop: (m: string, c: string) => req('POST', `${C(m, c)}/stop`, {}),
  recording: (m: string, c: string, on: boolean) => req('POST', `${C(m, c)}/recording`, { on }),
  getRecordingConfig: (m: string, c: string) =>
    req<RecordingConfig>('GET', `${C(m, c)}/recording-config`),
  updateRecordingConfig: (m: string, c: string, cfg: Partial<RecordingConfig>) =>
    req<RecordingConfig>('PATCH', `${C(m, c)}/recording-config`, cfg),
  lecturerMode: (m: string, c: string, on: boolean) => req('POST', `${C(m, c)}/lecturer-mode`, { on }),
  lockConference: (m: string, c: string, lockedOrOpts: boolean | LockConferenceOptions) =>
    req(
      'POST',
      `${C(m, c)}/lock`,
      typeof lockedOrOpts === 'boolean' ? { locked: lockedOrOpts } : lockedOrOpts
    ),
  muteGuests: (m: string, c: string, on: boolean) => req('POST', `${C(m, c)}/mute-guests`, { on }),
  setPresentation: (m: string, c: string, on: boolean) => req('POST', `${C(m, c)}/presentation`, { on }),
  updateMediaConfig: (m: string, c: string, cfg: ConferenceMediaConfig) =>
    req('PUT', `${C(m, c)}/media-config`, cfg),
  getAudioChannels: (m: string, c: string) =>
    req<ConferenceAudioChannels>('GET', `${C(m, c)}/audio-channels`),
  updateAudioChannels: (m: string, c: string, cfg: ConferenceAudioChannels) =>
    req<ConferenceAudioChannels>('PATCH', `${C(m, c)}/audio-channels`, cfg),
  getConferenceModerator: (m: string, c: string) =>
    req<ConferenceModeratorConfig>('GET', `${C(m, c)}/moderator`),
  setConferenceModerator: (m: string, c: string, cfg: Partial<ConferenceModeratorConfig>) =>
    req<ConferenceModeratorConfig>('PATCH', `${C(m, c)}/moderator`, cfg),
  listChatMessages: (m: string, c: string, limit = 100) =>
    req<ConferenceChatMessage[]>('GET', `${C(m, c)}/chat?limit=${limit}`),
  sendChatMessage: (m: string, c: string, text: string) =>
    req<ConferenceChatMessage>('POST', `${C(m, c)}/chat`, { text }),
  deleteChatMessage: (m: string, c: string, msgId: string) =>
    req<{ ok: boolean }>('DELETE', `${C(m, c)}/chat/${e(msgId)}`),

  // Participants & Layout
  action: (m: string, c: string, action: string, ids: string[], on?: boolean) =>
    req('POST', `${C(m, c)}/participants/action`, { action, ids, on }),
  getParticipantSettings: (m: string, c: string, pid: string) =>
    req<ParticipantSettings>('GET', `${C(m, c)}/participants/${e(pid)}/settings`),
  updateParticipantSettings: (m: string, c: string, pid: string, patch: Partial<ParticipantSettings>) =>
    req<ParticipantSettings>('PATCH', `${C(m, c)}/participants/${e(pid)}/settings`, patch),
  updateParticipantWatermark: (m: string, c: string, pid: string, watermark: string) =>
    req('PATCH', `${C(m, c)}/participants/${e(pid)}/watermark`, { watermark }),
  showTiter: (m: string, c: string, pid: string, opts: { text?: string; duration?: number } = {}) =>
    req('POST', `${C(m, c)}/participants/${e(pid)}/titer`, opts),
  showStatusBar: (m: string, c: string, pid: string, body: Record<string, unknown> = {}) =>
    req('POST', `${C(m, c)}/participants/${e(pid)}/status-bar`, body),
  getParticipantAudioChannels: (m: string, c: string, pid: string) =>
    req<ParticipantAudioChannels>('GET', `${C(m, c)}/participants/${e(pid)}/audio-channels`),
  updateParticipantAudioChannels: (m: string, c: string, pid: string, cfg: Partial<ParticipantAudioChannels>) =>
    req<ParticipantAudioChannels>('PATCH', `${C(m, c)}/participants/${e(pid)}/audio-channels`, cfg),
  getPersonalLayout: (m: string, c: string, pid: string) =>
    req<PersonalLayoutConfig>('GET', `${C(m, c)}/participants/${e(pid)}/layout`),
  setPersonalLayout: (m: string, c: string, pid: string, cfg: PersonalLayoutConfig) =>
    req<PersonalLayoutConfig>('POST', `${C(m, c)}/participants/${e(pid)}/layout`, cfg),
  participantSnapshotUrl: (m: string, c: string, pid: string, direction: 'in' | 'out' = 'in') =>
    `${C(m, c)}/participants/${e(pid)}/snapshot?direction=${e(direction)}`,

  invite: (m: string, c: string, numbers: string[]) =>
    req('POST', `${C(m, c)}/invite`, { numbers }),
  dial: (m: string, c: string, address: string, protocol = 'SIP', name?: string) =>
    req('POST', `${C(m, c)}/dial`, name ? { address, protocol, name } : { address, protocol }),
  move: (m: string, toConf: string, from: string, ids: string[]) =>
    req('POST', `${C(m, toConf)}/move`, { from, ids }),
  message: (
    m: string,
    c: string,
    text: string,
    ids?: string[],
    style?: {
      size?: number;
      position?: number;
      speed?: number;
      repeat?: number;
      opacity?: number;
      color?: string;
      background?: string;
      clear?: boolean;
    }
  ) => req('POST', `${C(m, c)}/message`, { text, ids, ...style }),
  mosaic: (m: string, c: string, mosaic: string) => req('PUT', `${C(m, c)}/mosaic`, { mosaic }),
  place: (m: string, c: string, cell: number, source: Record<string, unknown>) =>
    req('POST', `${C(m, c)}/layout/place`, { cell, source }),
  clear: (m: string, c: string, cell: number) => req('POST', `${C(m, c)}/layout/clear`, { cell }),
  clearAll: (m: string, c: string) => req('POST', `${C(m, c)}/layout/clear-all`),
  swap: (m: string, c: string, a: number, b: number) => req('POST', `${C(m, c)}/layout/swap`, { a, b }),
  monitor: (m: string, c: string, name?: string) =>
    req<{ url: string; conference: string; hasPin: boolean }>(
      'GET',
      `${C(m, c)}/monitor${name ? `?name=${e(name)}` : ''}`
    ),
  stopMonitor: (m: string, c: string) =>
    req<{ stopped: string[] }>('POST', `${C(m, c)}/monitor/stop`),

  // Directory, Licenses, CDR, Recordings
  directory: (m: string, refresh?: boolean) =>
    req<DirectoryEntry[]>('GET', `/api/mcus/${e(m)}/directory${refresh ? '?refresh=1' : ''}`),
  licenses: (m: string) => req<Record<string, unknown>>('GET', `/api/mcus/${e(m)}/licenses`),
  cdr: (m: string, q: Record<string, string> = {}) =>
    req<CdrRecord[] | { data?: CdrRecord[]; items?: CdrRecord[] }>(
      'GET',
      `/api/mcus/${e(m)}/cdr?${new URLSearchParams(q)}`
    ),
  getCdrByePacket: (m: string, id: string) =>
    req<{ id: string; packet: string }>('GET', `/api/mcus/${e(m)}/cdr/bye-packets/${e(id)}`),
  listCdrReports: (m: string) =>
    req<CdrReportItem[]>('GET', `/api/mcus/${e(m)}/cdr/reports`),
  createCdrReport: (m: string, body: Record<string, unknown>) =>
    req<CdrReportItem>('POST', `/api/mcus/${e(m)}/cdr/reports`, body),
  cdrReportDownloadUrl: (m: string, id: string) =>
    `/api/mcus/${e(m)}/cdr/reports/${e(id)}/download`,
  deleteCdrReport: (m: string, id: string) =>
    req<{ ok: boolean }>('DELETE', `/api/mcus/${e(m)}/cdr/reports/${e(id)}`),

  recordings: (m: string, q: Record<string, string> = {}) =>
    req<unknown>('GET', `/api/mcus/${e(m)}/recordings?${new URLSearchParams(q)}`),
  deleteRecording: (m: string, id: string) =>
    req('DELETE', `/api/mcus/${e(m)}/recordings/${e(id)}`),
  bulkDeleteRecordings: (m: string, ids: string[]) =>
    req<{ ok: boolean; deleted: number }>('POST', `/api/mcus/${e(m)}/recordings/bulk-delete`, { ids }),
  recordingDownloadUrl: (m: string, id: string) =>
    `/api/mcus/${e(m)}/recordings/${e(id)}/download`,
  recordingStreamUrl: (m: string, id: string) =>
    `/api/mcus/${e(m)}/recordings/${e(id)}/stream`,
  recordingThumbnailUrl: (m: string, id: string) =>
    `/api/mcus/${e(m)}/recordings/${e(id)}/thumbnail`,
  probeDownload: (url: string) =>
    req<{ ok: boolean; contentType?: string; contentLength?: string | null; filename?: string }>(
      'GET',
      `${url}${url.includes('?') ? '&' : '?'}probe=1`
    ),
  listRecordingConversions: (m: string, id: string) =>
    req<RecordingConversionsPayload | RecordingConversionItem[]>('GET', `/api/mcus/${e(m)}/recordings/${e(id)}/conversions`),
  createRecordingConversion: (m: string, id: string, body: { format: string }) =>
    req<RecordingConversionItem>('POST', `/api/mcus/${e(m)}/recordings/${e(id)}/conversions`, body),
  deleteRecordingConversion: (m: string, conversionId: string) =>
    req<{ ok: boolean }>('DELETE', `/api/mcus/${e(m)}/recording-conversions/${e(conversionId)}`),
  recordingConversionDownloadUrl: (m: string, conversionId: string) =>
    `/api/mcus/${e(m)}/recording-conversions/${e(conversionId)}/download`,
  listRecordingProtocols: (m: string, id: string) =>
    req<RecordingProtocolItem[]>('GET', `/api/mcus/${e(m)}/recordings/${e(id)}/protocols`),
  recordingProtocolDownloadUrl: (m: string, id: string, pid: string) =>
    `/api/mcus/${e(m)}/recordings/${e(id)}/protocols/${e(pid)}/download`,

  // MCU Native Accounts, Account Groups, Address Book, Schedules, Users, API Keys
  mcuAccounts: (m: string, q: Record<string, string> = {}) =>
    req<VinteoAccountItem[]>('GET', `/api/mcus/${e(m)}/accounts?${new URLSearchParams(q)}`),
  createMcuAccount: (m: string, body: Partial<VinteoAccountItem>) =>
    req<VinteoAccountItem>('POST', `/api/mcus/${e(m)}/accounts`, body),
  updateMcuAccount: (m: string, number: string, patch: Partial<VinteoAccountItem>) =>
    req<VinteoAccountItem>('PATCH', `/api/mcus/${e(m)}/accounts/${e(number)}`, patch),
  deleteMcuAccounts: (m: string, numbers: string[]) =>
    req<{ ok: boolean }>('POST', `/api/mcus/${e(m)}/accounts/delete`, { numbers }),

  mcuAccountGroups: (m: string) =>
    req<VinteoAccountGroupItem[]>('GET', `/api/mcus/${e(m)}/account-groups`),
  createMcuAccountGroup: (m: string, body: Partial<VinteoAccountGroupItem>) =>
    req<VinteoAccountGroupItem>('POST', `/api/mcus/${e(m)}/account-groups`, body),
  updateMcuAccountGroup: (m: string, id: string, patch: Partial<VinteoAccountGroupItem>) =>
    req<VinteoAccountGroupItem>('PATCH', `/api/mcus/${e(m)}/account-groups/${e(id)}`, patch),
  deleteMcuAccountGroup: (m: string, id: string) =>
    req<{ ok: boolean }>('DELETE', `/api/mcus/${e(m)}/account-groups/${e(id)}`),

  mcuAddressBook: (m: string) =>
    req<VinteoAddressBookItem[]>('GET', `/api/mcus/${e(m)}/address-book`),
  createMcuAddressBookContact: (m: string, body: Partial<VinteoAddressBookItem>) =>
    req<VinteoAddressBookItem>('POST', `/api/mcus/${e(m)}/address-book`, body),
  updateMcuAddressBookContact: (m: string, id: string, patch: Partial<VinteoAddressBookItem>) =>
    req<VinteoAddressBookItem>('PATCH', `/api/mcus/${e(m)}/address-book/${e(id)}`, patch),
  deleteMcuAddressBookContact: (m: string, id: string) =>
    req<{ ok: boolean }>('DELETE', `/api/mcus/${e(m)}/address-book/${e(id)}`),

  mcuSchedules: (m: string, q: Record<string, string> = {}) =>
    req<VinteoScheduleItem[]>('GET', `/api/mcus/${e(m)}/schedules?${new URLSearchParams(q)}`),
  createMcuSchedule: (m: string, body: Partial<VinteoScheduleItem>) =>
    req<VinteoScheduleItem>('POST', `/api/mcus/${e(m)}/schedules`, body),
  updateMcuSchedule: (m: string, conf: string, id: string, patch: Partial<VinteoScheduleItem>) =>
    req<VinteoScheduleItem>('PUT', `/api/mcus/${e(m)}/schedules/${e(conf)}/${e(id)}`, patch),
  deleteMcuSchedules: (m: string, ids: string[], conference?: string) =>
    req<{ ok: boolean }>('POST', `/api/mcus/${e(m)}/schedules/delete`, { ids, conference }),
  scheduleTempConference: (m: string, body: Record<string, unknown>) =>
    req<Record<string, unknown>>('POST', `/api/mcus/${e(m)}/schedules/temporary`, body),

  mcuUsers: (m: string) =>
    req<VinteoUserItem[]>('GET', `/api/mcus/${e(m)}/vinteo-users`),
  createMcuUser: (m: string, body: Partial<VinteoUserItem> & { password?: string }) =>
    req<VinteoUserItem>('POST', `/api/mcus/${e(m)}/vinteo-users`, body),
  updateMcuUser: (m: string, id: string, patch: Partial<VinteoUserItem> & { password?: string }) =>
    req<VinteoUserItem>('PATCH', `/api/mcus/${e(m)}/vinteo-users/${e(id)}`, patch),
  deleteMcuUser: (m: string, id: string) =>
    req<{ ok: boolean }>('DELETE', `/api/mcus/${e(m)}/vinteo-users/${e(id)}`),

  mcuApiKeys: (m: string) =>
    req<VinteoApiKeyItem[]>('GET', `/api/mcus/${e(m)}/vinteo-api-keys`),
  createMcuApiKey: (m: string, body: Partial<VinteoApiKeyItem>) =>
    req<VinteoApiKeyItem>('POST', `/api/mcus/${e(m)}/vinteo-api-keys`, body),
  updateMcuApiKey: (m: string, id: string, patch: Partial<VinteoApiKeyItem>) =>
    req<VinteoApiKeyItem>('PATCH', `/api/mcus/${e(m)}/vinteo-api-keys/${e(id)}`, patch),
  deleteMcuApiKey: (m: string, id: string) =>
    req<{ ok: boolean }>('DELETE', `/api/mcus/${e(m)}/vinteo-api-keys/${e(id)}`),

  // Conference groups (org units & manual groups)
  groups: () => req<ConferenceGroupNode[]>('GET', '/api/groups'),
  createGroup: (name: string, parentId?: string | null) =>
    req<ConferenceGroupNode>('POST', '/api/groups', { name, parentId }),
  updateGroup: (id: string, patch: { name?: string; parentId?: string | null }) =>
    req<ConferenceGroupNode>('PATCH', `/api/groups/${e(id)}`, patch),
  deleteGroup: (id: string) => req<{ removed: number }>('DELETE', `/api/groups/${e(id)}`),
  addGroupMembers: (id: string, members: Array<{ mcu: string; number: string }>) =>
    req('POST', `/api/groups/${e(id)}/members`, { members }),
  removeGroupMember: (id: string, mcu: string, number: string) =>
    req('DELETE', `/api/groups/${e(id)}/members/${e(mcu)}/${e(number)}`),
  syncOrgGroups: () => req<{ groups: number; tree: ConferenceGroupNode[] }>('POST', '/api/groups/sync-org', {}),
  inviteGroup: (id: string, mcu: string, conf: string) =>
    req('POST', `/api/groups/${e(id)}/invite`, { mcu, conf }),

  // Templates, Schedules, Shared Addressbook, Audit, Branding
  audit: (limit = 200, search = '') =>
    req<AuditEntry[]>('GET', `/api/audit?limit=${limit}${search ? `&search=${e(search)}` : ''}`),
  templates: () => req<TemplateItem[]>('GET', '/api/templates'),
  createTemplate: (tpl: Partial<TemplateItem>) => req<TemplateItem>('POST', '/api/templates', tpl),
  deleteTemplate: (id: string) => req<{ ok: boolean }>('DELETE', `/api/templates/${e(id)}`),
  schedules: () => req<ScheduleItem[]>('GET', '/api/schedules'),
  createSchedule: (sch: Partial<ScheduleItem>) => req<ScheduleItem>('POST', '/api/schedules', sch),
  runScheduleNow: (id: string) => req<{ ok: boolean; message?: string }>('POST', `/api/schedules/${e(id)}/run-now`, {}),
  deleteSchedule: (id: string) => req<{ ok: boolean }>('DELETE', `/api/schedules/${e(id)}`),
  addressbook: () => req<SharedAddressbook>('GET', '/api/addressbook'),
  saveAddressGroup: (g: Partial<AddressGroup>) => req<AddressGroup>('POST', '/api/addressbook/groups', g),
  deleteAddressGroup: (id: string) => req<{ ok: boolean }>('DELETE', `/api/addressbook/groups/${e(id)}`),
  saveAddressEntry: (entry: Partial<AddressEntry>) => req<AddressEntry>('POST', '/api/addressbook/entries', entry),
  deleteAddressEntry: (id: string) => req<{ ok: boolean }>('DELETE', `/api/addressbook/entries/${e(id)}`),
  branding: () => req<BrandingConfig>('GET', '/api/branding'),
  saveBranding: (b: Partial<BrandingConfig>) => req<BrandingConfig>('PUT', '/api/branding', b),
  uploadLogo: (data: string, ext?: string) => req<BrandingConfig>('POST', '/api/branding/logo', { data, ext }),
  deleteLogo: () => req<BrandingConfig>('DELETE', '/api/branding/logo'),
  uploadBackground: (data: string, ext?: string) => req<BrandingConfig>('POST', '/api/branding/background', { data, ext }),
  deleteBackground: () => req<BrandingConfig>('DELETE', '/api/branding/background'),

  // System, Gateways, Settings, Webhooks, OAuth2/API Keys & Extended Logs
  systemStatus: (m: string) => req<VinteoSystemStatus>('GET', `/api/mcus/${e(m)}/system/status`),
  gateways: (m: string) => req<VinteoGateway[]>('GET', `/api/mcus/${e(m)}/gateways`),
  saveGateway: (m: string, gw: Partial<VinteoGateway>) =>
    req<VinteoGateway>('POST', `/api/mcus/${e(m)}/gateways`, gw),
  updateGateway: (m: string, id: string, patch: Partial<VinteoGateway>) =>
    req<VinteoGateway>('PATCH', `/api/mcus/${e(m)}/gateways/${e(id)}`, patch),
  deleteGateway: (m: string, id: string) => req<{ ok: boolean }>('DELETE', `/api/mcus/${e(m)}/gateways/${e(id)}`),
  systemSettings: (m: string) => req<VinteoSystemSettings>('GET', `/api/mcus/${e(m)}/settings`),
  saveSystemSettings: (m: string, patch: Partial<VinteoSystemSettings>) =>
    req<VinteoSystemSettings>('PUT', `/api/mcus/${e(m)}/settings`, patch),
  webhooks: (m: string) => req<VinteoWebhookConfig[]>('GET', `/api/mcus/${e(m)}/webhooks`),
  saveWebhook: (m: string, wh: Partial<VinteoWebhookConfig> & { secret?: string }) =>
    req<VinteoWebhookConfig>('POST', `/api/mcus/${e(m)}/webhooks`, wh),
  updateWebhook: (m: string, id: string, patch: Partial<VinteoWebhookConfig> & { secret?: string }) =>
    req<VinteoWebhookConfig>('PATCH', `/api/mcus/${e(m)}/webhooks/${e(id)}`, patch),
  enableWebhook: (m: string, id: string) =>
    req<{ ok: boolean }>('POST', `/api/mcus/${e(m)}/webhooks/${e(id)}/enable`, {}),
  disableWebhook: (m: string, id: string) =>
    req<{ ok: boolean }>('POST', `/api/mcus/${e(m)}/webhooks/${e(id)}/disable`, {}),
  pingWebhook: (m: string, id: string) =>
    req<{ ok: boolean; status?: number; latencyMs?: number; message?: string }>(
      'POST',
      `/api/mcus/${e(m)}/webhooks/${e(id)}/ping`,
      {}
    ),
  webhookDaemon: (m: string) =>
    req<VinteoWebhookDaemonStatus>('GET', `/api/mcus/${e(m)}/webhooks/daemon`),
  webhookEvents: (m: string, limit = 100) =>
    req<VinteoWebhookEventItem[]>('GET', `/api/mcus/${e(m)}/webhooks/events?limit=${limit}`),
  webhookEventTypes: (m: string) =>
    req<string[]>('GET', `/api/mcus/${e(m)}/webhooks/events/types`),
  deleteWebhook: (m: string, id: string) => req<{ ok: boolean }>('DELETE', `/api/mcus/${e(m)}/webhooks/${e(id)}`),
  oauthKeys: () => req<OAuthApiKeyEntry[]>('GET', '/api/oauth-keys'),
  saveOAuthKey: (k: Partial<OAuthApiKeyEntry>) =>
    req<OAuthApiKeyEntry & { secretOnce?: string }>('POST', '/api/oauth-keys', k),
  deleteOAuthKey: (id: string) => req<{ ok: boolean }>('DELETE', `/api/oauth-keys/${e(id)}`),
  securityLogs: (limit = 100) => req<SecurityLogEntry[]>('GET', `/api/logs/security?limit=${limit}`),
  developerLogs: (limit = 100) => req<DeveloperLogEntry[]>('GET', `/api/logs/developer?limit=${limit}`),
};

export { opsApi as api };
