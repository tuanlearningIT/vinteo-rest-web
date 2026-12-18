import { buildTree, collectMembers, orgRows } from '../../services/groups.ts';
import { HttpError, need, type ApiRouter } from '../router.ts';
import type { ApiDeps } from './types.ts';

export function registerGroupRoutes(r: ApiRouter, { hub, store, sse, auditService, userOf }: ApiDeps) {
  const tree = async () => buildTree(await store.listGroups());

  r.get('/api/groups', { perm: 'console' }, tree);

  r.post('/api/groups', { perm: 'console' }, async ({ req, body }) => {
    need(body, 'name');
    const g = await store.createGroup({ name: String(body.name).trim(), parentId: body.parentId ?? null });
    await auditService.write(userOf(req), 'group.create', { id: g.id, name: g.name, parentId: g.parentId });
    sse.send('groups', await tree(), (c: any) => c.hasPerm('console'));
    return g;
  });

  r.patch('/api/groups/:id', { perm: 'console' }, async ({ req, params, body }) => {
    const patch: Record<string, any> = {};
    if (body.name !== undefined) {
      const trimmed = String(body.name).trim();
      if (!trimmed) throw new HttpError(400, 'Tên nhóm không được để trống');
      patch.name = trimmed;
    }
    if (body.parentId !== undefined) {
      if (body.parentId === params.id || (body.parentId && (await store.isDescendant(params.id, body.parentId)))) {
        throw new HttpError(400, 'Không thể đưa nhóm vào chính nó hoặc nhóm con của nó');
      }
      patch.parentId = body.parentId;
    }
    const g = await store.updateGroup(params.id, patch);
    if (!g) throw new HttpError(404, 'Không tìm thấy nhóm');
    await auditService.write(userOf(req), 'group.update', { id: params.id, ...patch });
    sse.send('groups', await tree(), (c: any) => c.hasPerm('console'));
    return g;
  });

  r.delete('/api/groups/:id', { perm: 'console' }, async ({ req, params }) => {
    const n = await store.deleteGroup(params.id);
    if (!n) throw new HttpError(404, 'Không tìm thấy nhóm');
    await auditService.write(userOf(req), 'group.delete', { id: params.id, removed: n });
    sse.send('groups', await tree(), (c: any) => c.hasPerm('console'));
    return { removed: n };
  });

  r.post('/api/groups/:id/members', { perm: 'console' }, async ({ req, params, body }) => {
    const members = (body?.members || [])
      .filter((m: any) => m?.mcu && m?.number)
      .map((m: any) => ({ mcu: String(m.mcu), number: String(m.number) }));
    if (!members.length) throw new HttpError(400, 'Chưa chọn thành viên');
    const g = await store.addMembers(params.id, members);
    if (!g) throw new HttpError(404, 'Không tìm thấy nhóm');
    await auditService.write(userOf(req), 'group.addMembers', { id: params.id, members });
    sse.send('groups', await tree(), (c: any) => c.hasPerm('console'));
    return g;
  });

  r.delete('/api/groups/:id/members/:mcu/:number', { perm: 'console' }, async ({ req, params }) => {
    const g = await store.removeMember(params.id, params.mcu, params.number);
    if (!g) throw new HttpError(404, 'Không tìm thấy nhóm');
    await auditService.write(userOf(req), 'group.removeMember', { id: params.id, mcu: params.mcu, number: params.number });
    sse.send('groups', await tree(), (c: any) => c.hasPerm('console'));
    return g;
  });

  r.post('/api/groups/sync-org', { perm: 'console' }, async ({ req }) => {
    const dirs: Array<{ mcu: string; items: any[] }> = [];
    for (const m of hub.listMcus()) {
      try {
        dirs.push({ mcu: m.id, items: await hub.directory(m.id, { force: true }) });
      } catch {
        /* skip offline MCU */
      }
    }
    const rows = orgRows(dirs);
    await store.replaceAutoGroups(rows);
    await auditService.write(userOf(req), 'group.syncOrg', { groups: rows.length });
    const t = await tree();
    sse.send('groups', t, (c: any) => c.hasPerm('console'));
    return { groups: rows.length, tree: t };
  });

  r.post('/api/groups/:id/invite', { perm: 'console' }, async ({ req, params, body }) => {
    need(body, 'mcu', 'conf');
    const rows = await store.listGroups();
    if (!rows.some((g: any) => g.id === params.id)) throw new HttpError(404, 'Không tìm thấy nhóm');
    const all = collectMembers(rows, params.id);
    const numbers = all.filter((m) => m.mcu === body.mcu).map((m) => m.number);
    const skipped = all.length - numbers.length;
    if (!numbers.length) throw new HttpError(400, 'Nhóm không có thành viên nào trên MCU này');
    const confId = String(body.conf);
    hub.clearDisconnected(body.mcu, confId, numbers);
    hub.undismissParticipants(body.mcu, confId, numbers);
    const startedAt = Date.now();
    const res = await hub.act(
      { mcu: body.mcu, conf: confId, action: 'group.invite', detail: { group: params.id, numbers }, user: userOf(req) },
      async (a) => {
        const current = new Map((await a.listAllParticipants(confId)).items.map((p: any) => [p.id, p]));
        const fresh = numbers.filter((n) => !current.has(n));
        if (fresh.length) await a.addParticipants(confId, fresh);
        const toCall = numbers.filter(
          (n) => !current.get(n)?.online && !hub.wasDisconnectedSince(body.mcu, confId, n, startedAt)
        );
        if (toCall.length) {
          await a.dialOut(confId, toCall);
          const cancelled = toCall.filter((n) => hub.wasDisconnectedSince(body.mcu, confId, n, startedAt));
          if (cancelled.length) {
            const resolved = await hub.resolveDisconnectTargets(body.mcu, confId, a, cancelled);
            await a.disconnect(confId, resolved).catch(() => null);
          }
        }
        return { added: fresh, called: toCall };
      }
    );
    return { ...res, skipped };
  });
}
