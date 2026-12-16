// Typed Fetch REST client for Vinteo Console Backend with OpsApiError & global 401 session-expiry event.
import type {
  AddressEntry,
  AddressGroup,
  AuditEntry,
  AuthUser,
  BrandingConfig,
  ConferenceDetail,
  ConferenceGroupNode,
  ConferenceSummary,
  DirectoryEntry,
  McuInfo,
  OAuthApiKeyEntry,
  ScheduleItem,
  SecurityLogEntry,
  SharedAddressbook,
  TemplateItem,
  VinteoGateway,
  VinteoSystemSettings,
  VinteoSystemStatus,
  VinteoWebhookConfig,
  DeveloperLogEntry,
} from '@/types/vinteo';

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
    const message = typeof json?.error === 'string' ? json.error : `Lỗi HTTP ${r.status}`;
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
  lecturerMode: (m: string, c: string, on: boolean) => req('POST', `${C(m, c)}/lecturer-mode`, { on }),
  lockConference: (m: string, c: string, locked: boolean) => req('POST', `${C(m, c)}/lock`, { locked }),
  muteGuests: (m: string, c: string, on: boolean) => req('POST', `${C(m, c)}/mute-guests`, { on }),
  setPresentation: (m: string, c: string, on: boolean) => req('POST', `${C(m, c)}/presentation`, { on }),
  setWebcast: (m: string, c: string, on: boolean) => req('POST', `${C(m, c)}/webcast`, { on }),
  updateMediaConfig: (
    m: string,
    c: string,
    cfg: {
      audioChannels?: number;
      maxBandwidthTx?: number;
      maxBandwidthRx?: number;
      imageOverlay?: Record<string, unknown>;
    }
  ) => req('PUT', `${C(m, c)}/media-config`, cfg),

  // Participants & Layout
  action: (m: string, c: string, action: string, ids: string[], on?: boolean) =>
    req('POST', `${C(m, c)}/participants/action`, { action, ids, on }),
  invite: (m: string, c: string, numbers: string[]) =>
    req('POST', `${C(m, c)}/invite`, { numbers }),
  dial: (m: string, c: string, address: string, protocol = 'SIP') =>
    req('POST', `${C(m, c)}/dial`, { address, protocol }),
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
    req<unknown>('GET', `/api/mcus/${e(m)}/cdr?${new URLSearchParams(q)}`),
  recordings: (m: string, q: Record<string, string> = {}) =>
    req<unknown>('GET', `/api/mcus/${e(m)}/recordings?${new URLSearchParams(q)}`),
  deleteRecording: (m: string, id: string) =>
    req('DELETE', `/api/mcus/${e(m)}/recordings/${e(id)}`),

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

  // System, Gateways, Settings, Webhooks, OAuth2/API Keys & Extended Logs
  systemStatus: (m: string) => req<VinteoSystemStatus>('GET', `/api/mcus/${e(m)}/system/status`),
  gateways: (m: string) => req<VinteoGateway[]>('GET', `/api/mcus/${e(m)}/gateways`),
  saveGateway: (m: string, gw: Partial<VinteoGateway>) =>
    req<VinteoGateway>('POST', `/api/mcus/${e(m)}/gateways`, gw),
  deleteGateway: (m: string, id: string) => req<{ ok: boolean }>('DELETE', `/api/mcus/${e(m)}/gateways/${e(id)}`),
  systemSettings: (m: string) => req<VinteoSystemSettings>('GET', `/api/mcus/${e(m)}/settings`),
  saveSystemSettings: (m: string, patch: Partial<VinteoSystemSettings>) =>
    req<VinteoSystemSettings>('PUT', `/api/mcus/${e(m)}/settings`, patch),
  webhooks: (m: string) => req<VinteoWebhookConfig[]>('GET', `/api/mcus/${e(m)}/webhooks`),
  saveWebhook: (m: string, wh: Partial<VinteoWebhookConfig> & { secret?: string }) =>
    req<VinteoWebhookConfig>('POST', `/api/mcus/${e(m)}/webhooks`, wh),
  deleteWebhook: (m: string, id: string) => req<{ ok: boolean }>('DELETE', `/api/mcus/${e(m)}/webhooks/${e(id)}`),
  oauthKeys: () => req<OAuthApiKeyEntry[]>('GET', '/api/oauth-keys'),
  saveOAuthKey: (k: Partial<OAuthApiKeyEntry>) =>
    req<OAuthApiKeyEntry & { secretOnce?: string }>('POST', '/api/oauth-keys', k),
  deleteOAuthKey: (id: string) => req<{ ok: boolean }>('DELETE', `/api/oauth-keys/${e(id)}`),
  securityLogs: (limit = 100) => req<SecurityLogEntry[]>('GET', `/api/logs/security?limit=${limit}`),
  developerLogs: (limit = 100) => req<DeveloperLogEntry[]>('GET', `/api/logs/developer?limit=${limit}`),
};

export { opsApi as api };
