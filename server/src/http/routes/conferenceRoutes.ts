import { MOSAICS } from '../../../../shared/mosaics.ts';
import type { AuthedRequest } from '../../types/server.ts';
import { HttpError, need, type ApiRouter } from '../router.ts';
import { mcuOf, type ApiDeps } from './types.ts';

const PARTICIPANT_ACTIONS = new Set([
  'mic',
  'blockMic',
  'camera',
  'audioOut',
  'videoOut',
  'disconnect',
  'call',
  'remove',
  'lecturer',
  'role',
  'giveFloor',
  'stopPresentation',
]);

function parseIds(body: any): string[] {
  const v = body?.ids;
  const list = (Array.isArray(v) ? v : v != null ? [v] : []).map(String).filter(Boolean);
  if (!list.length) throw new HttpError(400, 'Chưa chọn thành viên nào');
  return list;
}

export function registerConferenceRoutes(r: ApiRouter, { hub, userOf }: ApiDeps) {
  const actCtx = (req: AuthedRequest, params: Record<string, string>, action: string, detail?: any) => ({
    mcu: params.mcu,
    conf: params.conf,
    action,
    detail,
    user: userOf(req),
  });

  // ---------- Conferences CRUD & lifecycle ----------
  r.get('/api/mcus/:mcu/conferences', { perm: 'console' }, async ({ params, query }) => {
    mcuOf(hub, params);
    return query.refresh ? hub.refreshConferences(params.mcu) : hub.snapshotConferences(params.mcu);
  });

  r.get('/api/mcus/:mcu/conferences/:conf', { perm: 'console' }, async ({ params }) => {
    mcuOf(hub, params);
    return hub.refreshConference(params.mcu, params.conf);
  });

  r.post('/api/mcus/:mcu/conferences', { perm: 'console' }, async ({ req, params, body }) => {
    need(body, 'name');
    return hub.act(actCtx(req, params, 'conference.create', { name: body.name }), (a) =>
      a.createConference({ name: body.name, number: body.number, pin: body.pin })
    );
  });

  r.patch('/api/mcus/:mcu/conferences/:conf', { perm: 'console' }, ({ req, params, body }) =>
    hub.act(actCtx(req, params, 'conference.update', body), (a) => a.updateConference(params.conf, body || {}))
  );

  r.delete('/api/mcus/:mcu/conferences/:conf', { perm: 'console' }, ({ req, params }) =>
    hub.act(actCtx(req, params, 'conference.delete'), (a) => a.deleteConference(params.conf))
  );

  r.post('/api/mcus/:mcu/conferences/:conf/start', { perm: 'console' }, ({ req, params }) =>
    hub.act(actCtx(req, params, 'conference.start'), (a) => a.startConference(params.conf))
  );

  r.post('/api/mcus/:mcu/conferences/:conf/stop', { perm: 'console' }, ({ req, params }) =>
    hub.act(actCtx(req, params, 'conference.stop'), (a) => a.stopConference(params.conf))
  );

  r.post('/api/mcus/:mcu/conferences/:conf/recording', { perm: 'console' }, ({ req, params, body }) =>
    hub.act(actCtx(req, params, body?.on ? 'recording.start' : 'recording.stop'), (a) =>
      a.setRecording(params.conf, !!body?.on)
    )
  );

  r.post('/api/mcus/:mcu/conferences/:conf/lecturer-mode', { perm: 'console' }, ({ req, params, body }) =>
    hub.act(actCtx(req, params, body?.on ? 'lecturerMode.enable' : 'lecturerMode.disable'), (a) =>
      a.setLecturerMode(params.conf, !!body?.on)
    )
  );

  r.post('/api/mcus/:mcu/conferences/:conf/lock', { perm: 'console' }, ({ req, params, body }) =>
    hub.act(actCtx(req, params, body?.locked ? 'conference.lock' : 'conference.unlock'), (a) =>
      a.updateConference(params.conf, { locked: !!body?.locked })
    )
  );

  r.post('/api/mcus/:mcu/conferences/:conf/mute-guests', { perm: 'console' }, ({ req, params, body }) =>
    hub.act(actCtx(req, params, 'conference.muteGuests', { on: !!body?.on }), async (a) => {
      const list = await a.listParticipants(params.conf);
      const guests = (list.items || [])
        .filter((p: { online?: boolean; isModerator?: boolean; isLecturer?: boolean }) => p.online && !p.isModerator && !p.isLecturer)
        .map((p: { id: string | number }) => String(p.id));
      if (guests.length > 0) await a.setMic(params.conf, guests, !body?.on);
      return { ok: true, count: guests.length };
    })
  );

  r.post('/api/mcus/:mcu/conferences/:conf/presentation', { perm: 'console' }, ({ req, params, body }) =>
    hub.act(actCtx(req, params, body?.on ? 'presentation.enable' : 'presentation.disable'), (a) =>
      a.setPresentation(params.conf, !!body?.on)
    )
  );

  r.post('/api/mcus/:mcu/conferences/:conf/webcast', { perm: 'console' }, ({ req, params, body }) =>
    hub.act(actCtx(req, params, body?.on ? 'webcast.enable' : 'webcast.disable'), (a) =>
      a.setWebcast(params.conf, !!body?.on)
    )
  );

  r.put('/api/mcus/:mcu/conferences/:conf/media-config', { perm: 'console' }, ({ req, params, body }) =>
    hub.act(actCtx(req, params, 'conference.mediaConfig', body), (a) =>
      a.updateConference(params.conf, {
        audioChannels: body?.audioChannels,
        maxBandwidthTx: body?.maxBandwidthTx,
        maxBandwidthRx: body?.maxBandwidthRx,
        imageOverlay: body?.imageOverlay,
      })
    )
  );

  // ---------- Participants ----------
  r.post('/api/mcus/:mcu/conferences/:conf/participants/action', { perm: 'console' }, async ({ req, params, body }) => {
    mcuOf(hub, params);
    const action = body?.action;
    if (!PARTICIPANT_ACTIONS.has(action)) throw new HttpError(400, `Thao tác không hợp lệ: ${action}`);
    const list = parseIds(body);
    const on = body.on !== false;
    const c = params.conf;
    return hub.act(actCtx(req, params, `participant.${action}`, { ids: list, on }), async (a) => {
      switch (action) {
        case 'mic':
        case 'blockMic':
          return a.setMic(c, list, action === 'blockMic' ? !on : on);
        case 'camera':
          return a.setCamera(c, list, on);
        case 'audioOut':
          return a.setAudioOut(c, list, on);
        case 'videoOut':
          return a.setVideoOut(c, list, on);
        case 'disconnect':
          return a.disconnect(c, list);
        case 'call':
          return a.dialOut(c, list);
        case 'remove': {
          const res = await a.removeParticipants(c, list);
          if (res?.notFound?.length) hub.dismissParticipants(params.mcu, c, res.notFound);
          return res;
        }
        case 'lecturer':
          return a.setLecturer(c, list[0], on);
        case 'role':
          return a.setLecturer(c, list[0], body?.role === 'chair' || on);
        case 'giveFloor':
          await a.setMic(c, [list[0]], true);
          return a.setLecturer(c, list[0], true);
        case 'stopPresentation':
          return a.setPresentation(c, false);
        default:
          return null;
      }
    });
  });

  r.post('/api/mcus/:mcu/conferences/:conf/invite', { perm: 'console' }, ({ req, params, body }) => {
    mcuOf(hub, params);
    const numbers = (Array.isArray(body?.numbers) ? body.numbers : [])
      .map((n: unknown) => String(n ?? '').trim())
      .filter(Boolean);
    if (!numbers.length) throw new HttpError(400, 'Chưa chọn ai để mời');
    return hub.act(actCtx(req, params, 'participant.invite', { numbers }), async (a) => {
      const current = new Map((await a.listParticipants(params.conf)).items.map((p: any) => [p.id, p]));
      const fresh = numbers.filter((n: string) => !current.has(n));
      if (fresh.length) await a.addParticipants(params.conf, fresh);
      const toCall = numbers.filter((n: string) => !current.get(n)?.online);
      if (toCall.length) await a.dialOut(params.conf, toCall);
      return { added: fresh, called: toCall };
    });
  });

  r.post('/api/mcus/:mcu/conferences/:conf/dial', { perm: 'console' }, ({ req, params, body }) => {
    need(body, 'address');
    const protocol = body.protocol === 'H323' || body.protocol === 'H.323' ? 'H323' : 'SIP';
    return hub.act(actCtx(req, params, 'participant.dial', { address: body.address, protocol }), (a) =>
      a.dialAddress(params.conf, String(body.address).trim(), { protocol })
    );
  });

  r.post('/api/mcus/:mcu/conferences/:conf/move', { perm: 'console' }, ({ req, params, body }) => {
    need(body, 'from');
    const list = parseIds(body);
    return hub.act(actCtx(req, params, 'participant.move', { from: body.from, ids: list }), async (a) => {
      const res = await a.moveParticipants(
        params.conf,
        list.map((id) => ({ fromConfId: body.from, participantId: id }))
      );
      hub.scheduleRefresh(params.mcu, String(body.from), 200);
      return res;
    });
  });

  r.post('/api/mcus/:mcu/conferences/:conf/message', { perm: 'console' }, ({ req, params, body }) => {
    const clear = body?.clear === true;
    const text = clear ? String(body?.text || ' ') : String(body?.text ?? '').trim();
    if (!clear && !text) throw new HttpError(400, 'Thiếu trường bắt buộc: text');
    const style: Record<string, unknown> = {};
    if (clear) {
      style.clear = true;
    } else {
      if (body.size != null && Number.isFinite(Number(body.size))) {
        style.size = Math.max(1, Math.min(10, Math.round(Number(body.size))));
      }
      if (body.position != null && Number.isFinite(Number(body.position))) {
        style.position = Math.max(1, Math.min(10, Math.round(Number(body.position))));
      }
      if (body.speed != null && Number.isFinite(Number(body.speed))) {
        style.speed = Math.max(0, Math.min(5, Math.round(Number(body.speed))));
      }
      if (body.repeat != null && Number.isFinite(Number(body.repeat))) {
        style.repeat = Math.max(0, Math.min(10, Math.round(Number(body.repeat))));
      }
      if (body.opacity != null && Number.isFinite(Number(body.opacity))) {
        style.opacity = Math.max(0, Math.min(100, Math.round(Number(body.opacity))));
      }
      if (typeof body.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(body.color)) {
        style.color = body.color;
      }
      if (typeof body.background === 'string' && /^#[0-9a-fA-F]{6}$/.test(body.background)) {
        style.background = body.background;
      }
    }
    const ids = Array.isArray(body?.ids) && body.ids.length > 0 ? body.ids : undefined;
    return hub.act(actCtx(req, params, 'conference.message', { text, ...style }), (a) =>
      a.sendScreenMessage(params.conf, text, { participantIds: ids, ...style })
    );
  });

  // ---------- Layout ----------
  r.put('/api/mcus/:mcu/conferences/:conf/mosaic', { perm: 'console' }, ({ req, params, body }) => {
    need(body, 'mosaic');
    const code = String(body.mosaic);
    if (!MOSAICS[code]) throw new HttpError(400, `Mã layout ${code} không có trong danh mục`);
    return hub.act(actCtx(req, params, 'layout.mosaic', { mosaic: code }), async (a) => {
      const cur = await a.getLayout(params.conf);
      const n = MOSAICS[code].cells.length;
      return a.setLayout(params.conf, { layout: code, cells: cur.cells.slice(0, n), lecturerFlags: cur.lecturerFlags });
    });
  });

  r.post('/api/mcus/:mcu/conferences/:conf/layout/place', { perm: 'console' }, ({ req, params, body }) => {
    const cell = Number(body?.cell);
    if (!Number.isInteger(cell) || cell < 0 || cell >= 150) throw new HttpError(400, 'Số ô không hợp lệ');
    const src = body?.source || {};
    let source: any;
    if (src.kind === 'participant') {
      const id = String(src.id ?? '').trim();
      if (!id) throw new HttpError(400, 'Thiếu mã điểm cầu');
      source = { kind: 'participant', id };
    } else if (src.kind === 'account') {
      const number = String(src.number ?? '').trim();
      if (!number) throw new HttpError(400, 'Thiếu số tài khoản');
      source = { kind: 'account', number };
    } else if (src.kind === 'address') {
      source = {
        kind: 'address',
        address: String(src.address || '').trim(),
        protocol: src.protocol === 'H323' || src.protocol === 'H.323' ? 'H323' : 'SIP',
      };
    } else {
      throw new HttpError(400, 'Nguồn kéo thả không hợp lệ');
    }
    if (source.kind === 'address' && source.address.length < 3) throw new HttpError(400, 'Địa chỉ gọi ngoài quá ngắn');
    return hub.act(actCtx(req, params, 'layout.place', { cell, source }), (a) => a.placeInCell(params.conf, cell, source));
  });

  r.post('/api/mcus/:mcu/conferences/:conf/layout/clear', { perm: 'console' }, ({ req, params, body }) => {
    const cell = Number(body?.cell);
    if (!Number.isInteger(cell) || cell < 0 || cell >= 150) throw new HttpError(400, 'Số ô không hợp lệ');
    return hub.act(actCtx(req, params, 'layout.clear', { cell }), (a) => a.clearCell(params.conf, cell));
  });

  r.post('/api/mcus/:mcu/conferences/:conf/layout/clear-all', { perm: 'console' }, ({ req, params }) =>
    hub.act(actCtx(req, params, 'layout.clearAll'), (a) => a.clearAllCells(params.conf))
  );

  r.post('/api/mcus/:mcu/conferences/:conf/layout/swap', { perm: 'console' }, ({ req, params, body }) => {
    const x = Number(body?.a);
    const y = Number(body?.b);
    if (![x, y].every((v) => Number.isInteger(v) && v >= 0 && v < 150) || x === y) throw new HttpError(400, 'Cặp ô không hợp lệ');
    return hub.act(actCtx(req, params, 'layout.swap', { a: x, b: y }), async (a) => {
      const cur = await a.getLayout(params.conf);
      const cells = [...cur.cells];
      [cells[x], cells[y]] = [cells[y] ?? null, cells[x] ?? null];
      return a.setLayout(params.conf, { layout: cur.layout, cells, lecturerFlags: cur.lecturerFlags });
    });
  });

  // ---------- Monitor, Purgatory & Spectators ----------
  r.get('/api/mcus/:mcu/conferences/:conf/monitor', { perm: 'console' }, async ({ params, query }) => {
    const m = mcuOf(hub, params);
    const conf = await m.adapter.getConference(params.conf);
    const u = new URL('/client', m.cfg.baseUrl);
    u.searchParams.set('conference', params.conf);
    u.searchParams.set('displayName', query.name || m.cfg.monitor?.displayName || 'Giám sát');
    u.searchParams.set('call', 'true');
    u.searchParams.set('lock', 'true');
    u.searchParams.set(
      'nocontrols',
      m.cfg.monitor?.nocontrols ||
        'offerdesktop,offermobile,usermedia,chat,screenshare,sharefile,sharesecondcam,dtmfdialpad,videocam'
    );
    if (conf.pin) u.searchParams.set('pin', Buffer.from(String(conf.pin)).toString('base64'));
    return { url: u.toString(), conference: params.conf, hasPin: !!conf.pin };
  });

  r.post('/api/mcus/:mcu/conferences/:conf/monitor/stop', { perm: 'console' }, async ({ req, params }) => {
    const m = mcuOf(hub, params);
    const monitorName = (m.cfg.monitor?.displayName || 'Giám sát').trim().toLowerCase();
    return hub.act(actCtx(req, params, 'monitor.stop'), async (a) => {
      const { items } = await a.listParticipants(params.conf, { limit: 500 });
      const targets = items.filter((p: any) => {
        const proto = String(p.protocol ?? '').toUpperCase();
        const name = String(p.name ?? '').trim().toLowerCase();
        const isEphemeral = /^SIP\/[^/]+-0x[0-9a-f]+$/i.test(String(p.id ?? ''));
        return (proto === 'WS' && name === monitorName) || (!p.online && isEphemeral);
      });
      const onlineIds = targets.filter((p: any) => p.online).map((p: any) => String(p.id));
      const allIds = targets.map((p: any) => String(p.id));
      if (onlineIds.length) {
        await a.disconnect(params.conf, onlineIds).catch(() => null);
      }
      if (allIds.length) {
        const res = await a.removeParticipants(params.conf, allIds).catch(() => ({ removed: [], notFound: allIds }));
        if (res?.notFound?.length) hub.dismissParticipants(params.mcu, params.conf, res.notFound);
      }
      return { stopped: allIds };
    });
  });

  r.post('/api/mcus/:mcu/conferences/:conf/purgatory/:pid', { perm: 'console' }, ({ req, params }) =>
    hub.act(actCtx(req, params, 'purgatory.admit', { pid: params.pid }), (a) =>
      a.admitPurgatory(params.conf, params.pid)
    )
  );

  r.delete('/api/mcus/:mcu/conferences/:conf/purgatory/:pid', { perm: 'console' }, ({ req, params }) =>
    hub.act(actCtx(req, params, 'purgatory.reject', { pid: params.pid }), (a) =>
      a.rejectPurgatory(params.conf, params.pid)
    )
  );

  r.patch('/api/mcus/:mcu/conferences/:conf/spectators', { perm: 'console' }, ({ req, params, body }) =>
    hub.act(actCtx(req, params, 'spectators.modify', body), (a) =>
      a.modifySpectators(params.conf, body)
    )
  );
}
