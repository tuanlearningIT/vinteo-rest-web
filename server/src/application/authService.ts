// Cookie-based Auth & RBAC Service (ops_session HttpOnly + brute-force lockout + Basic fallback)
import { randomBytes } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { HttpError } from '../domain/errors.ts';
import type { JsonStore } from '../infra/jsonStore.ts';
import { hashPassword, sanitizeUser, verifyPasswordHashAsync, type UserStore } from '../infra/userStore.ts';
import type { AuthedRequest, AuthUser, Permission } from '../types/server.ts';

const COOKIE_NAME = 'vinteo_ops_session';
const SESSION_TTL_MS = 24 * 60 * 60 * 1000;
const SESSION_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_SESSIONS = 5000;
const ATTEMPT_STALE_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS_ENTRIES = 10000;
const DUMMY_HASH = hashPassword('dummy-timing-guard-password');

export function parseCookies(req: IncomingMessage): Record<string, string> {
  const out: Record<string, string> = {};
  const raw = req.headers.cookie || '';
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (!k) continue;
    try {
      out[k] = decodeURIComponent(v);
    } catch {
      out[k] = v;
    }
  }
  return out;
}

function resolveSecureRequest(req: IncomingMessage, trustProxy: boolean): boolean {
  if (trustProxy) {
    const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
    if (proto === 'https') return true;
  }
  return Boolean((req.socket as any)?.encrypted);
}

function resolveClientIp(req: IncomingMessage, trustProxy: boolean): string {
  if (trustProxy) {
    const xff = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
    if (xff) return xff;
  }
  return req.socket?.remoteAddress || 'local';
}

function mapScopesToPerms(scopes: string[] = []): Permission[] {
  const perms = new Set<Permission>();
  for (const raw of scopes) {
    const s = String(raw || '').trim().toLowerCase();
    if (s === 'admin' || s === '*') {
      perms.add('console');
      perms.add('recordings.view');
      perms.add('recordings.edit');
      perms.add('recordings.delete');
      perms.add('audit.view');
      perms.add('admin');
    } else if (s === 'console:read' || s === 'conference:control' || s === 'console') {
      perms.add('console');
    } else if (s === 'audit:read' || s === 'audit.view') {
      perms.add('audit.view');
    } else if (s === 'recordings:read' || s === 'recordings.view') {
      perms.add('recordings.view');
    } else if (s === 'recordings:write' || s === 'recordings.edit') {
      perms.add('recordings.view');
      perms.add('recordings.edit');
      perms.add('recordings.delete');
    }
  }
  return [...perms];
}

export function createAuthService({
  userStore,
  jsonStore,
  authEnabled = true,
  trustProxy = false,
}: {
  userStore: UserStore;
  jsonStore?: JsonStore;
  authEnabled?: boolean;
  trustProxy?: boolean;
}) {
  const sessions = new Map<string, { userId: string; createdAt: number; expiresAt: number }>();
  const attempts = new Map<string, { count: number; lockedUntil: number; lastAt: number }>();

  const getClientIp = (req: IncomingMessage) => resolveClientIp(req, trustProxy);
  const isSecureRequest = (req: IncomingMessage) => resolveSecureRequest(req, trustProxy);

  const cleanupTimer = setInterval(() => {
    const now = Date.now();
    for (const [k, s] of sessions) {
      if (s.expiresAt <= now || now - s.createdAt >= SESSION_MAX_AGE_MS) sessions.delete(k);
    }
    for (const [k, a] of attempts) {
      if ((a.lockedUntil && a.lockedUntil <= now) || (!a.lockedUntil && now - a.lastAt >= ATTEMPT_STALE_MS)) {
        attempts.delete(k);
      }
    }
  }, 5 * 60 * 1000);
  cleanupTimer.unref?.();

  function getClientKey(req: IncomingMessage, username: string): string {
    return `${getClientIp(req)}:${String(username || '').toLowerCase()}`;
  }

  function recordFailedAttempt(key: string, now: number): void {
    const prev = attempts.get(key);
    const expired = prev?.lockedUntil && prev.lockedUntil <= now;
    const count = expired ? 1 : (prev?.count || 0) + 1;
    let lockedUntil = 0;
    if (count >= 5) {
      const expMin = Math.min(15, Math.pow(2, count - 5));
      lockedUntil = now + expMin * 60 * 1000;
    }
    if (attempts.size >= MAX_ATTEMPTS_ENTRIES && !attempts.has(key)) {
      const first = attempts.keys().next().value;
      if (first) attempts.delete(first);
    }
    attempts.set(key, { count, lockedUntil, lastAt: now });
  }

  async function resolveSession(req: AuthedRequest): Promise<AuthUser | null> {
    req.authMethod = null;
    if (!authEnabled) {
      req.authMethod = 'bypass';
      const admin = userStore.list().find((u) => u.role === 'admin') || {
        id: 'guest',
        username: 'admin',
        displayName: 'Quản trị hệ thống',
        role: 'admin' as const,
        roleLabel: 'Quản trị hệ thống',
        perms: ['console', 'recordings.view', 'recordings.edit', 'recordings.delete', 'audit.view', 'admin'] as Permission[],
        disabled: false,
        createdAt: null,
        lastLoginAt: null,
      };
      return admin;
    }

    const now = Date.now();
    const cookies = parseCookies(req);
    const token = cookies[COOKIE_NAME];
    if (token) {
      const sess = sessions.get(token);
      if (sess && sess.expiresAt > now && now - sess.createdAt < SESSION_MAX_AGE_MS) {
        const u = userStore.findById(sess.userId);
        if (u && !u.disabled) {
          sess.expiresAt = Math.min(now + SESSION_TTL_MS, sess.createdAt + SESSION_MAX_AGE_MS);
          req.authMethod = 'cookie';
          return sanitizeUser(u);
        }
      }
      if (sess) sessions.delete(token);
    }

    const m = /^Basic\s+(.+)$/i.exec(req.headers.authorization || '');
    if (m) {
      const decoded = Buffer.from(m[1], 'base64').toString('utf8');
      const idx = decoded.indexOf(':');
      if (idx > 0) {
        const user = decoded.slice(0, idx);
        const pass = decoded.slice(idx + 1);
        const key = getClientKey(req, user);
        const rec = attempts.get(key);
        if (rec?.lockedUntil && rec.lockedUntil > now) return null;
        const u = userStore.findByUsername(user);
        const valid = u && !u.disabled
          ? await verifyPasswordHashAsync(pass, u.passwordHash)
          : (await verifyPasswordHashAsync(pass || 'x', DUMMY_HASH), false);
        if (valid && u) {
          attempts.delete(key);
          req.authMethod = 'basic';
          return sanitizeUser(u);
        }
        recordFailedAttempt(key, now);
      }
    }

    const rawApiKey = String(req.headers['x-api-key'] || '').trim();
    if (rawApiKey && jsonStore) {
      const apiKeyAttemptKey = `apikey:${getClientIp(req)}`;
      const akRec = attempts.get(apiKeyAttemptKey);
      if (akRec?.lockedUntil && akRec.lockedUntil > now) return null;

      const candidates = rawApiKey.length >= 10
        ? jsonStore.findOAuthKeysByPrefix(rawApiKey.slice(0, 10))
        : [];
      if (candidates.length === 0) {
        await verifyPasswordHashAsync(rawApiKey, DUMMY_HASH);
        recordFailedAttempt(apiKeyAttemptKey, now);
        return null;
      }
      for (const item of candidates) {
        if (item.secretHash && await verifyPasswordHashAsync(rawApiKey, item.secretHash)) {
          attempts.delete(apiKeyAttemptKey);
          void jsonStore.touchOAuthKeyUsage(item.id).catch(() => {});
          req.authMethod = 'apikey';
          const perms = mapScopesToPerms(item.scopes);
          return {
            id: `apikey:${item.id}`,
            username: `apikey:${item.clientId}`,
            displayName: item.name,
            role: perms.includes('admin') ? 'admin' : 'operator',
            roleLabel: 'API Key',
            perms,
            disabled: false,
            createdAt: item.createdAt || null,
            lastLoginAt: Date.now(),
          };
        }
      }
      recordFailedAttempt(apiKeyAttemptKey, now);
    }
    return null;
  }

  async function login(req: IncomingMessage, res: ServerResponse, username: string, password: string): Promise<AuthUser> {
    const key = getClientKey(req, username);
    const now = Date.now();
    const rec = attempts.get(key);
    if (rec?.lockedUntil && rec.lockedUntil > now) {
      const sec = Math.ceil((rec.lockedUntil - now) / 1000);
      throw new HttpError(429, `Đăng nhập sai quá nhiều lần. Vui lòng thử lại sau ${sec} giây.`);
    }

    const u = userStore.findByUsername(username);
    const passOk = u
      ? await verifyPasswordHashAsync(password, u.passwordHash)
      : (await verifyPasswordHashAsync(password || 'x', DUMMY_HASH), false);

    if (!u || !passOk || u.disabled) {
      recordFailedAttempt(key, now);
      throw new HttpError(401, 'Sai tên đăng nhập hoặc mật khẩu');
    }

    attempts.delete(key);
    await userStore.touchLogin(u.id);

    if (sessions.size >= MAX_SESSIONS) {
      const oldest = sessions.keys().next().value;
      if (oldest) sessions.delete(oldest);
    }
    const token = randomBytes(32).toString('hex');
    sessions.set(token, { userId: u.id, createdAt: now, expiresAt: now + SESSION_TTL_MS });
    const secure = isSecureRequest(req);
    const cookieFlags = secure ? 'SameSite=None; Secure; Partitioned' : 'SameSite=Lax';
    res.setHeader(
      'Set-Cookie',
      `${COOKIE_NAME}=${token}; HttpOnly; ${cookieFlags}; Path=/; Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`
    );
    return sanitizeUser(u);
  }

  function logout(req: IncomingMessage, res: ServerResponse): void {
    const cookies = parseCookies(req);
    if (cookies[COOKIE_NAME]) sessions.delete(cookies[COOKIE_NAME]);
    const secure = isSecureRequest(req);
    const cookieFlags = secure ? 'SameSite=None; Secure; Partitioned' : 'SameSite=Lax';
    res.setHeader('Set-Cookie', `${COOKIE_NAME}=; HttpOnly; ${cookieFlags}; Path=/; Max-Age=0`);
  }

  function revokeUserSessions(userId: string, keepReq?: IncomingMessage): void {
    const keepToken = keepReq ? parseCookies(keepReq)[COOKIE_NAME] : undefined;
    for (const [tok, sess] of sessions) {
      if (sess.userId === userId && tok !== keepToken) sessions.delete(tok);
    }
  }

  function requirePerm(req: AuthedRequest, perm?: Permission | string): AuthUser {
    const u = req.authUser;
    if (!u) throw new HttpError(401, 'Chưa đăng nhập');
    if (perm && !(u.perms as string[])?.includes(perm)) {
      throw new HttpError(403, 'Bạn không có quyền thực hiện thao tác này');
    }
    return u;
  }

  return {
    authEnabled,
    trustProxy,
    getClientIp,
    resolveSession,
    login,
    logout,
    revokeUserSessions,
    requirePerm,
    close: () => clearInterval(cleanupTimer),
  };
}

export type AuthService = ReturnType<typeof createAuthService>;
