import { randomBytes } from 'node:crypto';
import os from 'node:os';
import type { VinteoSystemStatus } from '../../../../shared/vinteo.ts';
import { HttpError, need, type ApiRouter } from '../router.ts';
import { mcuOf, type ApiDeps } from './types.ts';

const DEFAULT_VINTEO_VERSION = 'Vinteo 2.42';
const DEFAULT_SIP_PORT = 5060;
const DEFAULT_GW_MAX_CALLS = 60;
const DEFAULT_WEBHOOK_EVENTS = ['conference.started', 'conference.stopped'] as const;

function isRestrictedWebhookHost(rawHost: string, allowPrivate = false): boolean {
  const host = rawHost.replace(/^\[|\]$/g, '').toLowerCase();
  if (!host) return true;
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host === '0.0.0.0' ||
    host === '::' ||
    host === '::1' ||
    host === 'metadata.google.internal' ||
    host === 'metadata.goog'
  ) {
    return true;
  }
  if (/^127\./.test(host) || /^169\.254\./.test(host) || /^0\./.test(host)) {
    return true;
  }
  if (/^fe[89ab][0-9a-f]:/i.test(host)) {
    return true;
  }
  // IPv4-mapped IPv6 loopback / link-local / unspecified
  if (
    /^::ffff:(127\.|169\.254\.|0\.|7f[0-9a-f]{2}:|a9fe:|0{1,4}:0{1,4}$)/i.test(host)
  ) {
    return true;
  }
  if (!allowPrivate) {
    // RFC1918 private IPv4 ranges
    if (/^10\./.test(host) || /^172\.(1[6-9]|2\d|3[01])\./.test(host) || /^192\.168\./.test(host)) {
      return true;
    }
    // IPv6 ULA fc00::/7
    if (/^f[cd][0-9a-f]{2}:/i.test(host)) {
      return true;
    }
    // IPv4-mapped IPv6 RFC1918 (dotted-quad and URL-normalized hex forms)
    if (
      /^::ffff:(?:10\.|172\.(?:1[6-9]|2\d|3[01])\.|192\.168\.|a[0-9a-f]{2}:|ac1[0-9a-f]:|c0a8:)/i.test(host)
    ) {
      return true;
    }
  }
  return false;
}

function validateWebhookUrl(rawUrl: string, allowPrivateWebhooks = false): string {
  const trimmed = String(rawUrl || '').trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new HttpError(400, 'Địa chỉ Webhook URL không đúng định dạng (cần bắt đầu bằng http:// hoặc https://)');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new HttpError(400, 'Webhook URL chỉ chấp nhận giao thức http:// hoặc https://');
  }
  if (parsed.username || parsed.password) {
    throw new HttpError(400, 'Webhook URL không được chứa thông tin đăng nhập trực tiếp trong địa chỉ');
  }
  if (isRestrictedWebhookHost(parsed.hostname, allowPrivateWebhooks)) {
    throw new HttpError(400, 'Webhook URL không được trỏ tới địa chỉ nội bộ hoặc mạng riêng (loopback / metadata / LAN)');
  }
  return parsed.toString();
}

export function registerSystemRoutes(
  r: ApiRouter,
  { hub, jsonStore, authService, auditService, userOf, hashPassword, allowPrivateWebhooks = false }: ApiDeps
) {
  // ---------- System Status (Console Host CPU/RAM + MCU Nodes & Live MCU Gateways) ----------
  r.get('/api/mcus/:mcu/system/status', { perm: 'console' }, async ({ params }) => {
    const entry = mcuOf(hub, params);
    const totalMem = os.totalmem() || 1;
    const freeMem = os.freemem() || 0;
    const memPct = Math.round(((totalMem - freeMem) / totalMem) * 100);
    const load1 = os.loadavg()[0] || 0;
    const cpus = os.cpus()?.length || 1;
    const cpuPct = Math.min(100, Math.max(0, Math.round((load1 / cpus) * 100)));

    const gateways = await entry.adapter.listGateways().catch(() => jsonStore.listGateways());
    const onlineGw = gateways.filter((g: { status?: string; enabled?: boolean }) => g.status === 'active' || g.enabled === true).length;

    let version = entry.status?.version || '';
    if (!version) {
      try {
        const v = await entry.adapter.getVersion();
        if (v && typeof v === 'object' && v.version) version = String(v.version);
        else if (typeof v === 'string') version = v;
      } catch {
        // Keep fallback when MCU is unreachable
      }
    }
    if (!version) version = DEFAULT_VINTEO_VERSION;

    let mcuHost = 'localhost';
    try {
      if (entry.cfg?.baseUrl) mcuHost = new URL(entry.cfg.baseUrl).host;
    } catch { /* fallback */ }

    const status: VinteoSystemStatus = {
      mcuId: params.mcu,
      cpuPct,
      memPct,
      diskPct: null,
      telemetrySource: 'console-host',
      uptimeSec: Math.round(os.uptime()),
      version,
      nodes: [
        {
          id: `${params.mcu}-primary`,
          name: entry.cfg?.name || params.mcu,
          host: mcuHost,
          role: 'primary',
          status: entry.status?.ok ? 'online' : 'offline',
          cpuPct,
          memPct,
          version,
        },
      ],
      gatewaysOnline: onlineGw,
      gatewaysTotal: gateways.length,
      updatedAt: Date.now(),
    };
    return status;
  });

  // ---------- Gateways (Real Vinteo 2.42.4 MCU v1 API) ----------
  r.get('/api/mcus/:mcu/gateways', { perm: 'console' }, ({ params }) =>
    mcuOf(hub, params).adapter.listGateways()
  );

  r.post('/api/mcus/:mcu/gateways', { perm: 'admin' }, async ({ req, params, body }) => {
    mcuOf(hub, params);
    need(body, 'name', 'address');
    const payload = {
      name: String(body.name).trim(),
      protocol: ['SIP', 'H323', 'WebRTC', 'RTMP'].includes(body.protocol) ? body.protocol : 'SIP',
      address: String(body.address).trim(),
      port: Number(body.port) || DEFAULT_SIP_PORT,
      status: ['active', 'inactive', 'error'].includes(body.status) ? body.status : body.enabled === false ? 'inactive' : 'active',
      enabled: body.enabled !== undefined ? Boolean(body.enabled) : body.status !== 'inactive',
      prefix: body.prefix ? String(body.prefix).trim() : undefined,
      bandwidth: body.bandwidth ? Number(body.bandwidth) : undefined,
      maxCalls: Number(body.maxCalls) || DEFAULT_GW_MAX_CALLS,
      tls: !!body.tls,
    };
    const isUpdate = Boolean(body.id);
    return hub.act(
      { mcu: params.mcu, action: isUpdate ? 'gateway.update' : 'gateway.create', detail: { id: body.id, name: payload.name }, user: userOf(req) },
      (a) => (isUpdate ? a.updateGateway(String(body.id), payload) : a.createGateway(payload))
    );
  });

  r.patch('/api/mcus/:mcu/gateways/:id', { perm: 'admin' }, async ({ req, params, body }) => {
    mcuOf(hub, params);
    return hub.act(
      { mcu: params.mcu, action: 'gateway.update', detail: { id: params.id }, user: userOf(req) },
      (a) => a.updateGateway(params.id, body || {})
    );
  });

  r.delete('/api/mcus/:mcu/gateways/:id', { perm: 'admin' }, async ({ req, params }) => {
    mcuOf(hub, params);
    return hub.act(
      { mcu: params.mcu, action: 'gateway.delete', detail: { id: params.id }, user: userOf(req) },
      (a) => a.deleteGateway(params.id)
    );
  });

  // ---------- System Settings (Console per-MCU defaults) ----------
  r.get('/api/mcus/:mcu/settings', { perm: 'console' }, ({ params }) => {
    mcuOf(hub, params);
    return jsonStore.getSystemSettings();
  });

  r.put('/api/mcus/:mcu/settings', { perm: 'admin' }, async ({ req, params, body }) => {
    mcuOf(hub, params);
    const updated = await jsonStore.updateSystemSettings(body || {});
    await auditService.write(userOf(req), 'system.settings.update', updated);
    return updated;
  });

  // ---------- Webhooks (Real Vinteo 2.42.4 MCU v2 API) ----------
  r.get('/api/mcus/:mcu/webhooks/daemon', { perm: 'admin' }, ({ params }) =>
    mcuOf(hub, params).adapter.getWebhookDaemonStatus()
  );

  r.get('/api/mcus/:mcu/webhooks/events/types', { perm: 'admin' }, ({ params }) =>
    mcuOf(hub, params).adapter.listWebhookEventTypes()
  );

  r.get('/api/mcus/:mcu/webhooks/events', { perm: 'admin' }, ({ params, query }) =>
    mcuOf(hub, params).adapter.listWebhookEvents({
      limit: Number(query.limit) || 50,
      offset: Number(query.offset) || 0,
    })
  );

  r.get('/api/mcus/:mcu/webhooks', { perm: 'admin' }, ({ params }) =>
    mcuOf(hub, params).adapter.listWebhooks()
  );

  r.post('/api/mcus/:mcu/webhooks', { perm: 'admin' }, async ({ req, params, body }) => {
    mcuOf(hub, params);
    need(body, 'name', 'url');
    const safeUrl = validateWebhookUrl(body.url, allowPrivateWebhooks);
    const payload = {
      name: String(body.name).trim(),
      url: safeUrl,
      events: Array.isArray(body.events) && body.events.length ? body.events.map(String) : [...DEFAULT_WEBHOOK_EVENTS],
      enabled: body.enabled !== false,
      ...(body.secret ? { secret: String(body.secret) } : {}),
    };
    const isUpdate = Boolean(body.id);
    return hub.act(
      { mcu: params.mcu, action: isUpdate ? 'webhook.update' : 'webhook.create', detail: { id: body.id, name: payload.name }, user: userOf(req) },
      (a) => (isUpdate ? a.updateWebhook(String(body.id), payload) : a.createWebhook(payload))
    );
  });

  r.patch('/api/mcus/:mcu/webhooks/:id', { perm: 'admin' }, async ({ req, params, body }) => {
    mcuOf(hub, params);
    const patch: Record<string, unknown> = { ...(body || {}) };
    if (patch.url !== undefined) patch.url = validateWebhookUrl(String(patch.url), allowPrivateWebhooks);
    return hub.act(
      { mcu: params.mcu, action: 'webhook.update', detail: { id: params.id }, user: userOf(req) },
      (a) => a.updateWebhook(params.id, patch)
    );
  });

  r.post('/api/mcus/:mcu/webhooks/:id/enable', { perm: 'admin' }, async ({ req, params }) =>
    hub.act(
      { mcu: params.mcu, action: 'webhook.enable', detail: { id: params.id }, user: userOf(req) },
      (a) => a.enableWebhook(params.id)
    )
  );

  r.post('/api/mcus/:mcu/webhooks/:id/disable', { perm: 'admin' }, async ({ req, params }) =>
    hub.act(
      { mcu: params.mcu, action: 'webhook.disable', detail: { id: params.id }, user: userOf(req) },
      (a) => a.disableWebhook(params.id)
    )
  );

  r.post('/api/mcus/:mcu/webhooks/:id/ping', { perm: 'admin' }, async ({ req, params }) =>
    hub.act(
      { mcu: params.mcu, action: 'webhook.ping', detail: { id: params.id }, user: userOf(req) },
      (a) => a.pingWebhook(params.id)
    )
  );

  r.delete('/api/mcus/:mcu/webhooks/:id', { perm: 'admin' }, async ({ req, params }) =>
    hub.act(
      { mcu: params.mcu, action: 'webhook.delete', detail: { id: params.id }, user: userOf(req) },
      (a) => a.deleteWebhook(params.id)
    )
  );

  // ---------- Console OAuth 2.0 / API Keys ----------
  r.get('/api/oauth-keys', { perm: 'admin' }, () => jsonStore.listOAuthKeys());

  r.post('/api/oauth-keys', { perm: 'admin' }, async ({ req, body }) => {
    need(body, 'name');
    const type = body.type === 'oauth2' ? 'oauth2' : 'apikey';
    const isCreate = !body.id;
    const rawSecret = isCreate
      ? (type === 'apikey' ? `vtk_${randomBytes(24).toString('hex')}` : randomBytes(24).toString('hex'))
      : undefined;
    const secretHash = rawSecret ? await hashPassword(rawSecret) : undefined;
    const keyPrefix = rawSecret && rawSecret.length >= 10 ? rawSecret.slice(0, 10) : undefined;
    const entry = await jsonStore.upsertOAuthKey({
      id: body.id || `key_${Date.now()}`,
      name: String(body.name).trim(),
      type,
      clientId: body.clientId || `vinteo_${randomBytes(6).toString('hex')}`,
      keyPrefix,
      prefix: type === 'apikey' && rawSecret ? `${rawSecret.slice(0, 10)}...` : body.prefix,
      scopes: Array.isArray(body.scopes) ? body.scopes.map(String) : ['console:read', 'conference:control'],
      enabled: body.enabled !== false,
      createdAt: body.createdAt || Date.now(),
      lastUsedAt: body.lastUsedAt ?? null,
      secretHash,
    });
    const clientIp = authService.getClientIp(req);
    await jsonStore.appendSecurityLog({
      id: `sec_${Date.now()}`,
      ts: Date.now(),
      actor: userOf(req) || 'system',
      ip: clientIp,
      event: `oauth_key.${body.id ? 'update' : 'create'}`,
      severity: 'info',
      detail: `${entry.name} (${entry.type})`,
    });
    await auditService.write(userOf(req), 'oauthKey.save', { id: entry.id, name: entry.name, type: entry.type });
    return { ...entry, secretOnce: rawSecret };
  });

  r.delete('/api/oauth-keys/:id', { perm: 'admin' }, async ({ req, params }) => {
    if (!params.id) throw new HttpError(400, 'Thiếu ID');
    await jsonStore.deleteOAuthKey(params.id);
    await auditService.write(userOf(req), 'oauthKey.delete', { id: params.id });
    return { ok: true };
  });

  // ---------- Security & Developer Logs ----------
  r.get('/api/logs/security', { perm: 'audit.view' }, ({ query }) => {
    const limit = Math.min(500, Number(query.limit) || 100);
    return jsonStore.listSecurityLogs().slice(0, limit);
  });

  r.get('/api/logs/developer', { perm: 'audit.view' }, ({ query }) => {
    const limit = Math.min(500, Number(query.limit) || 100);
    return jsonStore.listDeveloperLogs().slice(0, limit);
  });
}
