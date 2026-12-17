// Builds the HTTP server: REST API, SSE events, MCU webhooks, Cookie Auth/RBAC, and the built web app.
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { createRouter, sendError, sendJson } from './http/router.ts';
import { createSseHub } from './http/sse.ts';
import { createStatic } from './http/static.ts';
import { registerApi } from './http/routes/index.ts';
import { createStore } from './store/index.ts';
import { McuHub } from './services/mcuHub.ts';
import { createVinteoWebhookHandler } from './mcu/vinteo/webhookHandler.ts';
import { createJsonStore } from './infra/jsonStore.ts';
import { createUserStore, hashPasswordAsync, verifyPasswordHash, verifyPasswordHashAsync } from './infra/userStore.ts';
import { createAuthService } from './application/authService.ts';
import { createAuditService } from './application/auditService.ts';
import { createAuditLogger } from './infra/auditLogger.ts';
import { createMeetingScheduler } from './application/scheduler.ts';
import type { AuthedRequest, ServerConfig } from './types/server.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
const serverDir = here.endsWith(path.join('dist', 'server', 'src'))
  ? path.resolve(here, '..', '..', '..')
  : path.resolve(here, '..');

const PUBLIC_GET_PATHS = new Set([
  '/api/health',
  '/api/auth/config',
  '/api/auth/me',
  '/api/branding',
  '/api/branding/logo',
  '/api/branding/background',
]);

const PUBLIC_POST_PATHS = new Set([
  '/api/auth/login',
  '/api/auth/logout',
]);

function isPublicApiRequest(method: string, pathname: string): boolean {
  const m = method.toUpperCase();
  if (m === 'GET' || m === 'HEAD') return PUBLIC_GET_PATHS.has(pathname);
  if (m === 'POST') return PUBLIC_POST_PATHS.has(pathname);
  return false;
}

const UNSAFE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function isSameOriginMutationAllowed(req: AuthedRequest): boolean {
  const expectedHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
    .split(',')[0]
    .trim()
    .toLowerCase();

  const secFetchSite = String(req.headers['sec-fetch-site'] || '').trim().toLowerCase();
  if (secFetchSite && secFetchSite !== 'same-origin' && secFetchSite !== 'none') {
    return false;
  }

  const origin = String(req.headers.origin || '').trim();
  if (origin) {
    if (origin === 'null') return false;
    try {
      if (new URL(origin).host.toLowerCase() !== expectedHost) return false;
    } catch {
      return false;
    }
    return true;
  }

  const referer = String(req.headers.referer || '').trim();
  if (referer) {
    try {
      if (new URL(referer).host.toLowerCase() !== expectedHost) return false;
    } catch {
      return false;
    }
  }

  return true;
}

export async function createApp(config: ServerConfig, { logger = console }: { logger?: Console } = {}) {
  const dataDir = config.dataDir ? path.resolve(config.dataDir) : path.resolve(serverDir, 'data');

  const store = await createStore(config.store);
  const jsonStore = await createJsonStore(dataDir);
  const userStore = await createUserStore(dataDir, config.auth?.users || []);
  const authService = createAuthService({
    userStore,
    jsonStore,
    authEnabled: config.auth?.enabled !== false,
    trustProxy: config.trustProxy === true,
  });
  const auditLogger = await createAuditLogger(dataDir);

  let lastWatched = new Set<string>();
  const handleWatchChange = () => {
    const cur = sse.watched();
    let hasNew = false;
    for (const k of cur) {
      if (!lastWatched.has(k)) {
        hasNew = true;
        break;
      }
    }
    lastWatched = cur;
    if (hasNew) hub.refreshWatched().catch(() => {});
  };

  const sse = createSseHub({
    onWatchChange: handleWatchChange,
    onClientConnect: (c) => {
      if (!c.watch) return;
      const [mcuId, confId] = c.watch.split(':');
      if (!mcuId || !confId || !hub.mcus.has(mcuId)) return;
      const snap = hub.snapshotConference(mcuId, confId);
      if (snap) sse.sendTo(c.id, 'conference', snap);
    },
  });
  const auditService = createAuditService({
    auditLogger,
    store,
    onEntry: (entry) => sse.send('audit', entry, (c) => c.hasPerm('audit.view')),
  });

  const hub = new McuHub({
    mcus: config.mcus || [],
    sse,
    store,
    auditWrite: (user, action, detail, meta) => auditService.write(user, action, detail, meta),
    polling: config.polling,
    logger,
  });

  const userOf = (req: AuthedRequest) => req.authUser?.username ?? null;

  const scheduler = createMeetingScheduler({
    hub,
    jsonStore,
    auditFn: (user, action, detail) => auditService.write(user, action, detail),
    logger,
  });

  const router = createRouter(authService);
  registerApi(router, {
    hub,
    store,
    sse,
    userOf,
    jsonStore,
    userStore,
    hashPassword: hashPasswordAsync,
    verifyPassword: verifyPasswordHashAsync,
    authService,
    auditService,
    scheduler,
    allowPrivateWebhooks: config.allowPrivateWebhooks === true,
  });

  const hooks = new Map<string, (req: any, res: any) => any>();
  for (const m of config.mcus || []) {
    const { handler, events } = createVinteoWebhookHandler({ authToken: m.webhookToken, serverId: m.id });
    events.on('event', (e) => hub.onWebhook(m.id, e));
    events.on('error', (e: any) => logger.warn?.(`[${m.id}] webhook: ${e.message}`));
    hooks.set(m.id, handler);
  }

  const serveStatic = config.webRoot ? createStatic(config.webRoot) : null;

  const expressApp = express();
  expressApp.disable('x-powered-by');
  expressApp.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' data: https://fonts.gstatic.com; img-src 'self' data: blob: https:; connect-src 'self'; frame-src 'self' http: https:; object-src 'none'; base-uri 'self'; form-action 'self'"
    );
    next();
  });
  expressApp.use(async (req, res) => {
    try {
      const areq = req as unknown as AuthedRequest;
      const url = new URL(req.url || '/', 'http://local');

      const hook = url.pathname.match(/^\/hooks\/([^/]+)\/?$/);
      if (hook) {
        let mcuKey: string;
        try {
          mcuKey = decodeURIComponent(hook[1]);
        } catch {
          return sendJson(res, 400, { error: 'Tham số URL không hợp lệ' });
        }
        const h = hooks.get(mcuKey);
        if (!h) return sendJson(res, 404, { error: 'unknown MCU' });
        return await h(areq, res);
      }

      const authUser = await authService.resolveSession(areq);
      areq.authUser = authUser;
      areq.user = authUser?.username ?? null;
      areq.role = authUser?.role ?? null;

      if (
        url.pathname.startsWith('/api/') &&
        !isPublicApiRequest(String(req.method || 'GET'), url.pathname) &&
        !authUser
      ) {
        return sendJson(res, 401, { error: 'Phiên đăng nhập đã hết hạn hoặc chưa đăng nhập' });
      }

      if (
        url.pathname.startsWith('/api/') &&
        UNSAFE_METHODS.has(String(req.method || 'GET').toUpperCase()) &&
        areq.authMethod === 'cookie' &&
        !isSameOriginMutationAllowed(areq)
      ) {
        return sendJson(res, 403, { error: 'Nguồn yêu cầu không hợp lệ' });
      }

      if (url.pathname === '/api/events') {
        return sse.connect(areq, res, Object.fromEntries(url.searchParams), authUser?.perms || [], authUser?.id ?? null);
      }
      if (await router.handle(areq, res)) return;
      if (serveStatic && (await serveStatic(areq, res))) return;
      sendJson(res, 404, { error: 'Không tìm thấy' });
    } catch (err) {
      sendError(res, err);
    }
  });

  const server = http.createServer(expressApp);

  return {
    server,
    hub,
    store,
    sse,
    jsonStore,
    userStore,
    authService,
    auditService,
    scheduler,
    async start(port = config.port ?? 8080, host = config.host ?? '0.0.0.0') {
      await new Promise<void>((r) => server.listen(port, host, r));
      await hub.start();
      return server.address();
    },
    async stop() {
      scheduler.stop();
      authService.close();
      sse.close();
      await hub.stop();
      (server as any).closeAllConnections?.();
      await new Promise<void>((r) => server.close(() => r()));
      await Promise.all([jsonStore.flush(), userStore.flush(), auditLogger.flush()]);
      await store.close();
    },
  };
}

export function verifyPassword(plain: string, stored: string): boolean {
  return verifyPasswordHash(plain, stored);
}
