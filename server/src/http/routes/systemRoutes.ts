import { randomBytes } from 'node:crypto';
import os from 'node:os';
import type { VinteoSystemStatus } from '../../../../shared/vinteo.ts';
import { HttpError, need, type ApiRouter } from '../router.ts';
import { mcuOf, type ApiDeps } from './types.ts';

const DEFAULT_VINTEO_VERSION = 'Vinteo 2.42';
const DEFAULT_SIP_PORT = 5060;
const DEFAULT_GW_MAX_CALLS = 60;
const DEFAULT_WEBHOOK_EVENTS = ['conference.started', 'conference.stopped'] as const;

function validateWebhookUrl(rawUrl: string): string {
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
  return parsed.toString();
}

export function registerSystemRoutes(r: ApiRouter, { hub, jsonStore, auditService, userOf, hashPassword }: ApiDeps) {
  // ---------- System Status (Console Host CPU/RAM + MCU Nodes & Gateways) ----------
  r.get('/api/mcus/:mcu/system/status', { perm: 'console' }, async ({ params }) => {
    const entry = mcuOf(hub, params);
    const totalMem = os.totalmem() || 1;
    const freeMem = os.freemem() || 0;
    const memPct = Math.round(((totalMem - freeMem) / totalMem) * 100);
    const load1 = os.loadavg()[0] || 0;
    const cpus = os.cpus()?.length || 1;
    const cpuPct = Math.min(100, Math.max(0, Math.round((load1 / cpus) * 100)));
    const gateways = jsonStore.listGateways();
    const onlineGw = gateways.filter((g: { status?: string }) => g.status === 'active').length;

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

  // ---------- Gateways ----------
  r.get('/api/mcus/:mcu/gateways', { perm: 'console' }, ({ params }) => {
    mcuOf(hub, params);
    return jsonStore.listGateways();
  });

  r.post('/api/mcus/:mcu/gateways', { perm: 'admin' }, async ({ req, params, body }) => {
    mcuOf(hub, params);
    need(body, 'name', 'address');
    const gw = await jsonStore.upsertGateway({
      id: body.id || `gw_${Date.now()}`,
      name: String(body.name).trim(),
      protocol: ['SIP', 'H323', 'WebRTC', 'RTMP'].includes(body.protocol) ? body.protocol : 'SIP',
      address: String(body.address).trim(),
      port: Number(body.port) || DEFAULT_SIP_PORT,
      status: ['active', 'inactive', 'error'].includes(body.status) ? body.status : 'active',
      activeCalls: Number(body.activeCalls) || 0,
      maxCalls: Number(body.maxCalls) || DEFAULT_GW_MAX_CALLS,
      tls: !!body.tls,
    });
    await auditService.write(userOf(req), 'gateway.save', { id: gw.id, name: gw.name });
    return gw;
  });

  r.delete('/api/mcus/:mcu/gateways/:id', { perm: 'admin' }, async ({ req, params }) => {
    mcuOf(hub, params);
    await jsonStore.deleteGateway(params.id);
    await auditService.write(userOf(req), 'gateway.delete', { id: params.id });
    return { ok: true };
  });

  // ---------- System Settings ----------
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

  // ---------- Webhooks ----------
  r.get('/api/mcus/:mcu/webhooks', { perm: 'admin' }, ({ params }) => {
    mcuOf(hub, params);
    return jsonStore.listWebhooks();
  });

  r.post('/api/mcus/:mcu/webhooks', { perm: 'admin' }, async ({ req, params, body }) => {
    mcuOf(hub, params);
    need(body, 'name', 'url');
    const safeUrl = validateWebhookUrl(body.url);
    const wh = await jsonStore.upsertWebhook({
      id: body.id || `wh_${Date.now()}`,
      name: String(body.name).trim(),
      url: safeUrl,
      events: Array.isArray(body.events) ? body.events.map(String) : [...DEFAULT_WEBHOOK_EVENTS],
      enabled: body.enabled !== false,
      secretMasked: body.secret ? '••••••••' : body.secretMasked || '••••••••',
      lastTriggeredAt: body.lastTriggeredAt ?? null,
      lastStatus: body.lastStatus ?? null,
    });
    await auditService.write(userOf(req), 'webhook.save', { id: wh.id, name: wh.name });
    return wh;
  });

  r.delete('/api/mcus/:mcu/webhooks/:id', { perm: 'admin' }, async ({ req, params }) => {
    mcuOf(hub, params);
    await jsonStore.deleteWebhook(params.id);
    await auditService.write(userOf(req), 'webhook.delete', { id: params.id });
    return { ok: true };
  });

  // ---------- OAuth 2.0 / API Keys ----------
  r.get('/api/oauth-keys', { perm: 'admin' }, () => jsonStore.listOAuthKeys());

  r.post('/api/oauth-keys', { perm: 'admin' }, async ({ req, body }) => {
    need(body, 'name');
    const type = body.type === 'oauth2' ? 'oauth2' : 'apikey';
    const isCreate = !body.id;
    const rawSecret = isCreate
      ? (type === 'apikey' ? `vtk_${randomBytes(24).toString('hex')}` : randomBytes(24).toString('hex'))
      : undefined;
    const secretHash = rawSecret ? await hashPassword(rawSecret) : undefined;
    const entry = await jsonStore.upsertOAuthKey({
      id: body.id || `key_${Date.now()}`,
      name: String(body.name).trim(),
      type,
      clientId: body.clientId || `vinteo_${randomBytes(6).toString('hex')}`,
      prefix: type === 'apikey' && rawSecret ? `${rawSecret.slice(0, 10)}...` : body.prefix,
      scopes: Array.isArray(body.scopes) ? body.scopes.map(String) : ['console:read', 'conference:control'],
      enabled: body.enabled !== false,
      createdAt: body.createdAt || Date.now(),
      lastUsedAt: body.lastUsedAt ?? null,
      secretHash,
    });
    const clientIp = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket?.remoteAddress || '127.0.0.1';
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
