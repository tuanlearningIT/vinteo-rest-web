import { HttpError, need, type ApiRouter } from '../router.ts';
import type { ApiDeps } from './types.ts';

export function registerAuthRoutes(r: ApiRouter, { hub, store, jsonStore, userStore, verifyPassword, authService, auditService, sse, userOf }: ApiDeps) {
  r.get('/api/health', () => ({
    ok: true,
    mcus: hub.listMcus().map((m) => ({ id: m.id, ok: m.status.ok })),
    store: store.kind,
  }));

  r.get('/api/auth/config', () => ({
    authEnabled: authService.authEnabled !== false,
    branding: jsonStore.getBranding(),
  }));

  r.get('/api/auth/me', ({ req }) => ({
    authenticated: !!req.authUser,
    user: req.authUser || null,
  }));

  r.get('/api/me', { perm: 'login' }, ({ req }) => ({
    user: req.authUser?.username || 'guest',
    displayName: req.authUser?.displayName || req.authUser?.username || 'guest',
    role: req.authUser?.role || 'admin',
    roleLabel: req.authUser?.roleLabel || 'Quản trị hệ thống',
    perms: req.authUser?.perms || [],
  }));

  r.post('/api/auth/login', async ({ req, res, body }) => {
    need(body, 'username', 'password');
    const user = await authService.login(req, res, body.username, body.password);
    await auditService.write(user.username, 'auth.login', { username: user.username, role: user.role });
    return { ok: true, user };
  });

  r.post('/api/auth/logout', async ({ req, res }) => {
    const uname = req.authUser?.username || null;
    const uid = req.authUser?.id || null;
    authService.logout(req, res);
    if (uid) sse.closeForUser(uid);
    if (uname) await auditService.write(uname, 'auth.logout', { username: uname });
    return { ok: true };
  });

  r.post('/api/auth/password', { perm: 'login' }, async ({ req, body }) => {
    const me = req.authUser!;
    need(body, 'currentPassword', 'newPassword');
    const rec = userStore.findById(me.id);
    if (!rec) throw new HttpError(404, 'Không tìm thấy tài khoản');
    if (!(await verifyPassword(body.currentPassword, rec.passwordHash))) {
      throw new HttpError(400, 'Mật khẩu hiện tại không đúng');
    }
    try {
      await userStore.update(me.id, { password: body.newPassword });
    } catch (e: any) {
      throw new HttpError(400, e.message);
    }
    authService.revokeUserSessions(me.id, req);
    await auditService.write(userOf(req), 'auth.passwordChange', { username: me.username });
    return { ok: true };
  });
}
