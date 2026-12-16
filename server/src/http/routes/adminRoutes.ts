import { HttpError, need, type ApiRouter } from '../router.ts';
import type { ApiDeps } from './types.ts';

export function registerAdminRoutes(r: ApiRouter, { jsonStore, auditService, scheduler, userOf }: ApiDeps) {
  // ---------- Audit ----------
  r.get('/api/audit', { perm: 'audit.view' }, async ({ query }) =>
    auditService.list({ limit: Number(query.limit) || 200, search: query.search, user: query.user })
  );

  // ---------- Templates ----------
  r.get('/api/templates', { perm: 'console' }, () => jsonStore.listTemplates());

  r.post('/api/templates', { perm: 'console' }, async ({ req, body }) => {
    need(body, 'name');
    const item = await jsonStore.upsertTemplate({
      id: body.id || `tpl_${Date.now()}`,
      name: String(body.name).trim(),
      mcu: body.mcu || '',
      conf: body.conf || '',
      mosaic: body.mosaic || '105',
      banner: body.banner || '',
      autoRecord: !!body.autoRecord,
      participants: Array.isArray(body.participants) ? body.participants : [],
    });
    await auditService.write(userOf(req), 'template.save', { id: item.id, name: item.name });
    return item;
  });

  r.delete('/api/templates/:id', { perm: 'console' }, async ({ req, params }) => {
    await jsonStore.deleteTemplate(params.id);
    await auditService.write(userOf(req), 'template.delete', { id: params.id });
    return { ok: true };
  });

  // ---------- Schedules ----------
  r.get('/api/schedules', { perm: 'console' }, () => jsonStore.listSchedules());

  r.post('/api/schedules', { perm: 'console' }, async ({ req, body }) => {
    need(body, 'title', 'mcu', 'conf', 'startAt');
    const startTs = new Date(body.startAt).getTime();
    if (!Number.isFinite(startTs)) throw new HttpError(400, 'Thời gian bắt đầu không hợp lệ');
    if (body.endAt) {
      const endTs = new Date(body.endAt).getTime();
      if (!Number.isFinite(endTs) || endTs <= startTs) {
        throw new HttpError(400, 'Thời gian kết thúc phải sau thời gian bắt đầu');
      }
    }
    const allowedStatuses = new Set(['pending', 'running', 'completed', 'missed', 'error']);
    const status = body.id && allowedStatuses.has(body.status) ? body.status : 'pending';
    const item = await jsonStore.upsertSchedule({
      id: body.id || `sch_${Date.now()}`,
      status,
      title: String(body.title).trim(),
      mcu: String(body.mcu),
      conf: String(body.conf),
      templateId: body.templateId || '',
      startAt: body.startAt,
      endAt: body.endAt || '',
      mosaic: body.mosaic || '',
      banner: body.banner || '',
      autoRecord: !!body.autoRecord,
      autoEnd: body.autoEnd !== false,
      participants: Array.isArray(body.participants) ? body.participants : [],
    });
    await auditService.write(userOf(req), 'schedule.save', { id: item.id, title: item.title, conf: item.conf });
    return item;
  });

  r.post('/api/schedules/:id/run-now', { perm: 'console' }, async ({ req, params }) => {
    try {
      const res = await scheduler.runNow(params.id);
      await auditService.write(userOf(req), 'schedule.runNow', { id: params.id, ok: res.ok });
      return res;
    } catch (e: unknown) {
      throw new HttpError(400, e instanceof Error ? e.message : 'Không thể chạy lịch họp');
    }
  });

  r.delete('/api/schedules/:id', { perm: 'console' }, async ({ req, params }) => {
    await jsonStore.deleteSchedule(params.id);
    await auditService.write(userOf(req), 'schedule.delete', { id: params.id });
    return { ok: true };
  });

  // ---------- Shared Addressbook ----------
  r.get('/api/addressbook', { perm: 'console' }, () => ({
    groups: jsonStore.listAddressGroups(),
    entries: jsonStore.listAddressEntries(),
  }));

  r.post('/api/addressbook/groups', { perm: 'console' }, async ({ req, body }) => {
    need(body, 'name');
    try {
      const g = await jsonStore.upsertAddressGroup({
        id: body.id || `abg_${Date.now()}`,
        name: String(body.name).trim(),
        parentId: body.parentId ? String(body.parentId) : null,
      });
      await auditService.write(userOf(req), 'addressbook.groupSave', { name: g.name, parentId: g.parentId });
      return g;
    } catch (e: unknown) {
      throw new HttpError(400, e instanceof Error ? e.message : 'Không thể lưu nhóm danh bạ');
    }
  });

  r.delete('/api/addressbook/groups/:id', { perm: 'console' }, async ({ req, params }) => {
    await jsonStore.deleteAddressGroup(params.id);
    await auditService.write(userOf(req), 'addressbook.groupDelete', { id: params.id });
    return { ok: true };
  });

  r.post('/api/addressbook/entries', { perm: 'console' }, async ({ req, body }) => {
    need(body, 'name', 'address');
    const e = await jsonStore.upsertAddressEntry({
      id: body.id || `abe_${Date.now()}`,
      groupId: body.groupId || null,
      name: String(body.name).trim(),
      address: String(body.address).trim(),
      protocol: body.protocol === 'H323' ? 'H323' : 'SIP',
      note: body.note || '',
    });
    await auditService.write(userOf(req), 'addressbook.entrySave', { name: e.name, address: e.address });
    return e;
  });

  r.delete('/api/addressbook/entries/:id', { perm: 'console' }, async ({ req, params }) => {
    await jsonStore.deleteAddressEntry(params.id);
    await auditService.write(userOf(req), 'addressbook.entryDelete', { id: params.id });
    return { ok: true };
  });
}
