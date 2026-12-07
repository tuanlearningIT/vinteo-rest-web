import { HttpError, need, type ApiRouter } from '../router.ts';
import type { ApiDeps } from './types.ts';

export function registerUserRoutes(r: ApiRouter, { userStore, authService, auditService, sse, userOf }: ApiDeps) {
  r.get('/api/users', { perm: 'admin' }, () => userStore.list());

  r.post('/api/users', { perm: 'admin' }, async ({ req, body }) => {
    need(body, 'username', 'role', 'password');
    try {
      const u = await userStore.create(body);
      await auditService.write(userOf(req), 'user.create', { username: u.username, role: u.role });
      return u;
    } catch (e: any) {
      throw new HttpError(400, e.message);
    }
  });

  r.patch('/api/users/:id', { perm: 'admin' }, async ({ req, params, body }) => {
    const me = req.authUser!;
    if (me.id === params.id && body?.disabled === true) {
      throw new HttpError(400, 'Không thể tự khóa tài khoản đang đăng nhập');
    }
    try {
      const u = await userStore.update(params.id, body || {});
      if (!u) throw new HttpError(404, 'Không tìm thấy người dùng');
      if (body?.password || body?.disabled === true || body?.role !== undefined) {
        authService.revokeUserSessions(params.id);
        sse.closeForUser(params.id);
      }
      await auditService.write(userOf(req), 'user.update', { id: params.id, role: u.role, disabled: u.disabled });
      return u;
    } catch (e: any) {
      if (e instanceof HttpError) throw e;
      throw new HttpError(400, e.message);
    }
  });

  r.delete('/api/users/:id', { perm: 'admin' }, async ({ req, params }) => {
    const me = req.authUser!;
    if (me.id === params.id) throw new HttpError(400, 'Không thể tự xóa tài khoản đang đăng nhập');
    try {
      const ok = await userStore.remove(params.id);
      if (!ok) throw new HttpError(404, 'Không tìm thấy người dùng');
      authService.revokeUserSessions(params.id);
      sse.closeForUser(params.id);
      await auditService.write(userOf(req), 'user.delete', { id: params.id });
      return { ok: true };
    } catch (e: any) {
      if (e instanceof HttpError) throw e;
      throw new HttpError(400, e.message);
    }
  });
}
