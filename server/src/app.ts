// Builds the HTTP server: REST API, SSE events, MCU webhooks, Cookie Auth/RBAC, and the built web app.
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { createRouter, sendError, sendJson } from './http/router.ts';
import { createSseHub } from './http/sse.ts';
import { createWsHub } from './http/ws.ts';
import { createStatic } from './http/static.ts';
import { registerApi } from './http/routes/index.ts';
import { createStore } from './store/index.ts';
import { McuHub } from './services/mcuHub.ts';
import { createVinteoWebhookHandler } from './mcu/vinteo/webhookHandler.ts';
import { createJsonStore } from './infra/jsonStore.ts';
import { createUserStore, verifyPasswordHash, verifyPasswordHashAsync } from './infra/userStore.ts';
import { createAuthService } from './application/authService.ts';
import { createAuditService } from './application/auditService.ts';
import { createAuditLogger } from './infra/auditLogger.ts';
import { createMeetingScheduler } from './application/scheduler.ts';
import type { AuthedRequest, ServerConfig } from './types/server.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
const serverDir = here.endsWith(path.join('dist', 'server', 'src'))
  ? path.resolve(here, '..', '..', '..')
  : path.resolve(here, '..');

const PUBLIC_API_PATHS = new Set([
  '/api/health',
  '/api/auth/config',
  '/api/auth/login',
  '/api/auth/logout',
  '/api/auth/me',
  '/api/branding',
  '/api/branding/logo',
]);

export async function createApp(config: ServerConfig, { logger = console }: { logger?: Console } = {}) {
  const dataDir = config.dataDir ? path.resolve(config.dataDir) : path.resolve(serverDir, 'data');

  const store = await createStore(config.store);
  const jsonStore = await createJsonStore(dataDir);
  const userStore = await createUserStore(dataDir, config.auth?.users || []);
  const authService = createAuthService({ userStore, authEnabled: config.auth?.enabled !== false });
  const auditLogger = await createAuditLogger(dataDir);

  let lastWatched = new Set<string>();
  const handleWatchChange = () => {
    const cur = realtimeHub.watched();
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

  const sseHub = createSseHub({ onWatchChange: handleWatchChange });
  const wsHub = createWsHub({
    onWatchChange: handleWatchChange,
    resolveSession: (req) => authService.resolveSession(req as AuthedRequest),
  });

  const realtimeHub = {
    get size() {
      return sseHub.size + wsHub.size;
    },
    watched(): Set<string> {
      const merged = new Set<string>(sseHub.watched());
      for (const w of wsHub.watched()) merged.add(w);
      return merged;
    },
    connect: sseHub.connect,
    send(event: string, data: unknown, filter?: (c: { hasPerm: (p: string) => boolean }) => boolean): void {
      sseHub.send(event, data, filter);
      wsHub.send(event, data, filter);
    },
    closeForUser(userId: string | null | undefined): void {
      sseHub.closeForUser(userId);
      wsHub.closeForUser(userId);
    },
    close(): void {
      sseHub.close();
      wsHub.close();
    },
  };
  const sse = realtimeHub;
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
    verifyPassword: verifyPasswordHashAsync,
    authService,
    auditService,
    scheduler,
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

      if (url.pathname.startsWith('/api/') && !PUBLIC_API_PATHS.has(url.pathname) && !authUser) {
        return sendJson(res, 401, { error: 'Phiên đăng nhập đã hết hạn hoặc chưa đăng nhập' });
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
  wsHub.attach(server);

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
