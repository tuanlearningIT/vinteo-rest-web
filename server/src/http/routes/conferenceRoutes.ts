import { MOSAICS } from '../../../../shared/mosaics.ts';
import {
  canonicalCallTargetId,
  isEphemeralBrowserParticipant,
  isExternalCallTargetId,
  stripProtoPrefix,
} from '../../services/mcuHub.ts';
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
  'dismissFloor',
  'stopPresentation',
  'show',
  'hide',
]);

function parseIds(body: any): string[] {
  const v = body?.ids;
  const list = (Array.isArray(v) ? v : v != null ? [v] : []).map(String).filter(Boolean);
  if (!list.length) throw new HttpError(400, 'Chưa chọn thành viên nào');
  return list;
}

function clampNum(val: unknown, min: number, max: number): number | undefined {
  if (val === undefined || val === null || val === '') return undefined;
  const n = Number(val);
  if (!Number.isFinite(n)) return undefined;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function sanitizeRecordingPatch(body: any): Record<string, unknown> {
  const patch: Record<string, unknown> = {};
  if (typeof body?.resolution === 'string' && body.resolution.trim()) {
    patch.resolution = body.resolution.trim();
  }
  const bw = clampNum(body?.bandwidth ?? body?.bitrate, 64, 32768);
  if (bw !== undefined) patch.bandwidth = bw;
  if (body?.onlyAudio !== undefined) {
    patch.onlyAudio = Boolean(body.onlyAudio);
  } else if (body?.recordAudioOnly !== undefined) {
    patch.onlyAudio = Boolean(body.recordAudioOnly);
  }
  if (body?.recordProtocols !== undefined) {
    patch.recordProtocols = Boolean(body.recordProtocols);
  }
  return patch;
}

export function registerConferenceRoutes(r: ApiRouter, { hub, userOf }: ApiDeps) {
  const actCtx = (req: AuthedRequest, params: Record<string, string>, action: string, detail?: any) => ({
    mcu: params.mcu,
    conf: params.conf,
    action,
    detail,
    user: userOf(req),
  });

  const disconnectSafely = async (mcuId: string, confId: string, adapter: any, rawIds: string[]) => {
    const plan = await hub.resolveDisconnectPlan(mcuId, confId, adapter, rawIds);
    if (plan.live.length > 0) {
      await adapter.disconnect(confId, plan.live);
    }
    for (const cand of plan.fallback) {
      try {
        await adapter.disconnect(confId, [cand]);
      } catch (e: any) {
        if (e?.httpStatus !== 404 && e?.httpStatus !== 422) throw e;
      }
    }
  };

  // ---------- Conferences CRUD & lifecycle ----------
  r.get('/api/mcus/:mcu/conferences', { perm: 'console' }, async ({ params, query }) => {
    mcuOf(hub, params);
    return query.refresh ? hub.refreshConferences(params.mcu) : hub.snapshotConferences(params.mcu);
  });

  // Generate quick PIN via Vinteo v2 (/api/v2/conferences/pin) — register before :conf param route
  r.get('/api/mcus/:mcu/conferences/pin', { perm: 'console' }, async ({ params }) => {
    return mcuOf(hub, params).adapter.generatePin();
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

  r.get('/api/mcus/:mcu/conferences/:conf/recording-config', { perm: 'console' }, ({ params }) =>
    mcuOf(hub, params).adapter.getRecordingConfig(params.conf)
  );

  r.patch('/api/mcus/:mcu/conferences/:conf/recording-config', { perm: 'console' }, ({ req, params, body }) => {
    const patch = sanitizeRecordingPatch(body || {});
    return hub.act(actCtx(req, params, 'recording.config.update', patch), (a) =>
      a.updateRecordingConfig(params.conf, patch)
    );
  });

  r.post('/api/mcus/:mcu/conferences/:conf/lecturer-mode', { perm: 'console' }, ({ req, params, body }) =>
    hub.act(actCtx(req, params, body?.on ? 'lecturerMode.enable' : 'lecturerMode.disable'), (a) =>
      a.setLecturerMode(params.conf, !!body?.on)
    )
  );

  // Vinteo 2.42.4 Lock: maps onto openConference + pin + allowAnonymousCalls (never sends invalid `locked`)
  r.post('/api/mcus/:mcu/conferences/:conf/lock', { perm: 'console' }, ({ req, params, body }) => {
    const patch: Record<string, unknown> = {};
    if (body?.openConference !== undefined) {
      patch.openConference = Boolean(body.openConference);
    } else if (body?.locked !== undefined) {
      patch.openConference = !body.locked;
    }
    if (body?.allowAnonymousCalls !== undefined) {
      patch.allowAnonymousCalls = Boolean(body.allowAnonymousCalls);
    }
    if (body?.pin !== undefined) {
      const p = body.pin === null ? null : String(body.pin).trim();
      patch.pin = p === '' ? null : p;
    }
    const locking = patch.openConference === false;
    return hub.act(actCtx(req, params, locking ? 'conference.lock' : 'conference.unlock', patch), (a) =>
      a.updateConference(params.conf, patch)
    );
  });

  // Native Vinteo 2.42.4 mute-guests via notLecturer: true (and listAllParticipants fallback)
  r.post('/api/mcus/:mcu/conferences/:conf/mute-guests', { perm: 'console' }, ({ req, params, body }) =>
    hub.act(actCtx(req, params, 'conference.muteGuests', { on: !!body?.on }), (a) =>
      a.muteGuests(params.conf, !!body?.on)
    )
  );

  r.post('/api/mcus/:mcu/conferences/:conf/presentation', { perm: 'console' }, ({ req, params, body }) =>
    hub.act(actCtx(req, params, body?.on ? 'presentation.enable' : 'presentation.disable'), (a) =>
      a.setPresentation(params.conf, !!body?.on)
    )
  );

  // Vinteo 2.42.4 Media Config: only valid PatchConferenceNumber fields
  r.put('/api/mcus/:mcu/conferences/:conf/media-config', { perm: 'console' }, ({ req, params, body }) => {
    const patch: Record<string, unknown> = {};
    const bw = clampNum(body?.anonymousBandwidth ?? body?.maxBandwidthTx, 64, 16384);
    if (bw !== undefined) patch.anonymousBandwidth = bw;
    if (typeof body?.anonymousResolution === 'string' && body.anonymousResolution.trim()) {
      patch.anonymousResolution = body.anonymousResolution.trim();
    }
    const fps = clampNum(body?.anonymousFPS, 5, 60);
    if (fps !== undefined) patch.anonymousFPS = fps;
    for (const k of [
      'micOff',
      'reCall',
      'displayWatermark',
      'showSelfVideo',
      'recordingIndication',
      'autoLayout',
      'cropVideo',
    ] as const) {
      if (body?.[k] !== undefined) patch[k] = Boolean(body[k]);
    }
    return hub.act(actCtx(req, params, 'conference.mediaConfig', patch), (a) =>
      a.updateConference(params.conf, patch)
    );
  });

  // Room Audio Channels (v2)
  r.get('/api/mcus/:mcu/conferences/:conf/audio-channels', { perm: 'console' }, ({ params }) =>
    mcuOf(hub, params).adapter.getConferenceAudioChannels(params.conf)
  );

  r.patch('/api/mcus/:mcu/conferences/:conf/audio-channels', { perm: 'console' }, ({ req, params, body }) =>
    hub.act(actCtx(req, params, 'conference.audioChannels.update', body), (a) =>
      a.updateConferenceAudioChannels(params.conf, body || {})
    )
  );

  // Moderator (v2) & Conference Chat (v1)
  r.get('/api/mcus/:mcu/conferences/:conf/moderator', { perm: 'console' }, ({ params }) =>
    mcuOf(hub, params).adapter.getConferenceModerator(params.conf)
  );

  r.patch('/api/mcus/:mcu/conferences/:conf/moderator', { perm: 'console' }, ({ req, params, body }) =>
    hub.act(actCtx(req, params, 'conference.moderator.update', body), (a) =>
      a.setConferenceModerator(params.conf, body || {})
    )
  );

  r.get('/api/mcus/:mcu/conferences/:conf/chat', { perm: 'console' }, ({ params, query }) =>
    mcuOf(hub, params).adapter.listChatMessages(params.conf, {
      limit: Number(query.limit) || 100,
      offset: Number(query.offset) || 0,
    })
  );

  r.post('/api/mcus/:mcu/conferences/:conf/chat', { perm: 'console' }, ({ req, params, body }) => {
    const msg = String(body?.message ?? body?.text ?? '').trim();
    if (!msg) throw new HttpError(400, 'Thiếu nội dung tin nhắn');
    return hub.act(actCtx(req, params, 'conference.chat.send', { message: msg }), (a) =>
      a.sendChatMessage(params.conf, msg, userOf(req) || 'Operator')
    );
  });

  r.delete('/api/mcus/:mcu/conferences/:conf/chat/:msgId', { perm: 'console' }, ({ req, params }) =>
    hub.act(actCtx(req, params, 'conference.chat.delete', { msgId: params.msgId }), (a) =>
      a.deleteChatMessage(params.conf, params.msgId)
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
        case 'disconnect': {
          const cachedParts: any[] = hub.snapshotConference(params.mcu, c)?.participants ?? [];
          for (const reqId of list) {
            const reqCanon = canonicalCallTargetId(reqId);
            const match = cachedParts.find(
              (p: any) =>
                String(p.id) === reqId ||
                (!isEphemeralBrowserParticipant(p) && canonicalCallTargetId(String(p.id)) === reqCanon)
            );
            if (match && !isEphemeralBrowserParticipant(match)) {
              hub.retainParticipant(params.mcu, c, {
                id: String(match.id),
                name: match.name,
                protocol: match.protocol,
              });
            }
          }
          hub.markDisconnected(params.mcu, c, list);
          await disconnectSafely(params.mcu, c, a, list);
          return { ok: true };
        }
        case 'call': {
          hub.clearDisconnected(params.mcu, c, list);
          hub.undismissParticipants(params.mcu, c, list);
          const startedAt = Date.now();
          const toCall = list.filter((id) => !hub.wasDisconnectedSince(params.mcu, c, id, startedAt));
          if (!toCall.length) return { ok: true, cancelled: true };

          const liveResp = await a.listAllParticipants(c).catch(() => null);
          const liveIds = new Set<string>((liveResp?.items ?? []).map((p: any) => String(p.id)));
          const rosterIds: string[] = [];
          const externalIds: string[] = [];
          const missingAccountIds: string[] = [];

          for (const id of toCall) {
            if (liveIds.has(id)) {
              rosterIds.push(id);
            } else {
              const retained = hub.getRetainedParticipant(params.mcu, c, id);
              if (retained?.isExternal || isExternalCallTargetId(id)) {
                externalIds.push(id);
              } else {
                missingAccountIds.push(id);
              }
            }
          }

          let res: any = { ok: true };
          if (rosterIds.length > 0) {
            try {
              res = await a.dialOut(c, rosterIds);
            } catch (err: any) {
              const extFallback = rosterIds.filter((id) => {
                const retained = hub.getRetainedParticipant(params.mcu, c, id);
                return retained?.isExternal || isExternalCallTargetId(id);
              });
              if (extFallback.length === rosterIds.length && (err?.httpStatus === 404 || err?.httpStatus === 422)) {
                externalIds.push(...extFallback);
              } else {
                throw err;
              }
            }
          }
          if (missingAccountIds.length > 0) {
            await a.addParticipants(c, missingAccountIds);
            const stillToCall = missingAccountIds.filter((id) => !hub.wasDisconnectedSince(params.mcu, c, id, startedAt));
            if (stillToCall.length > 0) {
              res = await a.dialOut(c, stillToCall);
            }
          }
          for (const id of externalIds) {
            if (hub.wasDisconnectedSince(params.mcu, c, id, startedAt)) continue;
            const retained = hub.getRetainedParticipant(params.mcu, c, id);
            const bare = stripProtoPrefix(id);
            const protoRaw = String(retained?.protocol || '').toUpperCase();
            const protocol =
              /^(?:H323|OOH323)\//i.test(id) || protoRaw === 'H323' || protoRaw === 'H.323' ? 'H323' : 'SIP';
            hub.retainParticipant(params.mcu, c, {
              id: `${protocol}/${bare}`,
              name: retained?.name || bare,
              protocol,
              isExternal: true,
            });
            hub.registerActiveDial(params.mcu, c, bare, protocol);
            try {
              await a.dialAddress(c, bare, { protocol });
            } finally {
              hub.unregisterActiveDial(params.mcu, c, bare);
            }
          }

          const cancelled = toCall.filter((id) => hub.wasDisconnectedSince(params.mcu, c, id, startedAt));
          if (cancelled.length) {
            await disconnectSafely(params.mcu, c, a, cancelled).catch(() => null);
          }
          return res ?? { ok: true };
        }
        case 'remove': {
          hub.forgetRetainedParticipants(params.mcu, c, list);
          hub.dismissParticipants(params.mcu, c, list);
          const res = await a.removeParticipants(c, list);
          return res;
        }
        case 'lecturer':
          return a.setLecturer(c, list[0], on);
        case 'role': {
          const role = body?.role === 'chair' || (body?.role !== 'participant' && on) ? 'chair' : 'participant';
          return a.setParticipantRole(c, list, role);
        }
        case 'giveFloor': {
          await a.setMic(c, [list[0]], true);
          await a.setLecturer(c, list[0], true);
          await a.approveFloorRequest(c, list[0]).catch(() => null);
          hub.dismissFloorRequests(params.mcu, c, [list[0]]);
          return { ok: true, gaveFloor: list[0] };
        }
        case 'dismissFloor': {
          hub.dismissFloorRequests(params.mcu, c, list);
          return a.dismissFloorRequests(c, list);
        }
        case 'stopPresentation':
          for (const pid of list) {
            await a.stopParticipantPresentation(c, pid);
          }
          return { ok: true, stopped: list };
        case 'show':
          return a.showParticipants(c, list);
        case 'hide':
          return a.hideParticipants(c, list);
        default:
          return null;
      }
    });
  });

  // Advanced Participant Controls (Part 3)
  r.get('/api/mcus/:mcu/conferences/:conf/participants/:pid/settings', { perm: 'console' }, ({ params }) =>
    mcuOf(hub, params).adapter.getParticipantSettings(params.conf, params.pid)
  );

  r.patch('/api/mcus/:mcu/conferences/:conf/participants/:pid/settings', { perm: 'console' }, ({ req, params, body }) =>
    hub.act(actCtx(req, params, 'participant.settings.update', { pid: params.pid, ...body }), (a) =>
      a.updateParticipantSettings(params.conf, params.pid, body || {})
    )
  );

  r.patch('/api/mcus/:mcu/conferences/:conf/participants/:pid/watermark', { perm: 'console' }, ({ req, params, body }) => {
    const watermark = String(body?.watermark ?? '').trim();
    return hub.act(actCtx(req, params, 'participant.watermark.update', { pid: params.pid, watermark }), (a) =>
      a.updateParticipantWatermark(params.conf, params.pid, watermark)
    );
  });

  r.post('/api/mcus/:mcu/conferences/:conf/participants/:pid/titer', { perm: 'console' }, ({ req, params, body }) =>
    hub.act(actCtx(req, params, 'participant.showTiter', { pid: params.pid }), (a) =>
      a.showCaption(params.conf, params.pid, {
        text: typeof body?.text === 'string' ? body.text.trim() : undefined,
        duration: clampNum(body?.duration, 1, 120),
      })
    )
  );

  r.post('/api/mcus/:mcu/conferences/:conf/participants/:pid/status-bar', { perm: 'console' }, ({ req, params, body }) =>
    hub.act(actCtx(req, params, 'participant.statusBar', { pid: params.pid }), (a) =>
      a.showParticipantStatusBar(params.conf, params.pid, body || {})
    )
  );

  r.get('/api/mcus/:mcu/conferences/:conf/participants/:pid/audio-channels', { perm: 'console' }, ({ params }) =>
    mcuOf(hub, params).adapter.getParticipantAudioChannels(params.conf, params.pid)
  );

  r.patch('/api/mcus/:mcu/conferences/:conf/participants/:pid/audio-channels', { perm: 'console' }, ({ req, params, body }) =>
    hub.act(actCtx(req, params, 'participant.audioChannels.update', { pid: params.pid, ...body }), (a) =>
      a.updateParticipantAudioChannels(params.conf, params.pid, body || {})
    )
  );

  r.get('/api/mcus/:mcu/conferences/:conf/participants/:pid/layout', { perm: 'console' }, ({ params }) =>
    mcuOf(hub, params).adapter.getPersonalLayout(params.conf, params.pid)
  );

  r.post('/api/mcus/:mcu/conferences/:conf/participants/:pid/layout', { perm: 'console' }, ({ req, params, body }) => {
    const layout = String(body?.layout ?? body?.mosaic ?? 'auto');
    if (layout !== 'auto' && !MOSAICS[layout]) throw new HttpError(400, `Mã layout ${layout} không hợp lệ`);
    return hub.act(actCtx(req, params, 'participant.personalLayout.set', { pid: params.pid, layout }), (a) =>
      a.setPersonalLayout(params.conf, params.pid, {
        layout,
        cells: Array.isArray(body?.cells) ? body.cells : [],
        lecturerFlags: Array.isArray(body?.lecturerFlags) ? body.lecturerFlags : undefined,
        hideSelf: body?.hideSelf !== undefined ? Boolean(body.hideSelf) : undefined,
      })
    );
  });

  r.get('/api/mcus/:mcu/conferences/:conf/participants/:pid/snapshot', { perm: 'console' }, async ({ params, query, res }) => {
    const adapter = mcuOf(hub, params).adapter;
    const { contentType, buffer } = await adapter.fetchSnapshot(params.conf, params.pid, {
      direction: query.direction === 'out' ? 'out' : 'in',
    });
    res.writeHead(200, {
      'Content-Type': contentType || 'image/jpeg',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    res.end(buffer);
  });

  r.post('/api/mcus/:mcu/conferences/:conf/invite', { perm: 'console' }, ({ req, params, body }) => {
    mcuOf(hub, params);
    const numbers = (Array.isArray(body?.numbers) ? body.numbers : [])
      .map((n: unknown) => String(n ?? '').trim())
      .filter(Boolean);
    if (!numbers.length) throw new HttpError(400, 'Chưa chọn ai để mời');
    hub.clearDisconnected(params.mcu, params.conf, numbers);
    hub.undismissParticipants(params.mcu, params.conf, numbers);
    const startedAt = Date.now();
    return hub.act(actCtx(req, params, 'participant.invite', { numbers }), async (a) => {
      const current = new Map((await a.listAllParticipants(params.conf)).items.map((p: any) => [p.id, p]));
      const fresh = numbers.filter((n: string) => !current.has(n));
      if (fresh.length) await a.addParticipants(params.conf, fresh);
      const toCall = numbers.filter(
        (n: string) => !current.get(n)?.online && !hub.wasDisconnectedSince(params.mcu, params.conf, n, startedAt)
      );
      if (toCall.length) {
        await a.dialOut(params.conf, toCall);
        const cancelled = toCall.filter((n: string) => hub.wasDisconnectedSince(params.mcu, params.conf, n, startedAt));
        if (cancelled.length) {
          await disconnectSafely(params.mcu, params.conf, a, cancelled).catch(() => null);
        }
      }
      return { added: fresh, called: toCall };
    });
  });

  r.post('/api/mcus/:mcu/conferences/:conf/dial', { perm: 'console' }, ({ req, params, body }) => {
    need(body, 'address');
    const addr = String(body.address).trim();
    const bare = stripProtoPrefix(addr);
    const protocol = body.protocol === 'H323' || body.protocol === 'H.323' ? 'H323' : 'SIP';
    const name = typeof body?.name === 'string' && body.name.trim() ? body.name.trim() : bare;
    hub.clearDisconnected(params.mcu, params.conf, [addr]);
    const startedAt = Date.now();
    return hub.act(actCtx(req, params, 'participant.dial', { address: addr, protocol }), async (a) => {
      if (hub.wasDisconnectedSince(params.mcu, params.conf, addr, startedAt)) {
        return { ok: true, cancelled: true };
      }
      hub.retainParticipant(params.mcu, params.conf, {
        id: `${protocol}/${bare}`,
        name,
        protocol,
        isExternal: true,
      });
      hub.registerActiveDial(params.mcu, params.conf, addr, protocol);
      let res: any;
      try {
        res = await a.dialAddress(params.conf, bare, { protocol });
      } catch (err: any) {
        if (/not active/i.test(String(err?.message || ''))) {
          hub.forgetRetainedParticipants(params.mcu, params.conf, [`${protocol}/${bare}`, addr]);
        }
        throw err;
      } finally {
        hub.unregisterActiveDial(params.mcu, params.conf, addr);
      }
      if (hub.wasDisconnectedSince(params.mcu, params.conf, addr, startedAt)) {
        await disconnectSafely(params.mcu, params.conf, a, [addr]).catch(() => null);
        return { ok: true, cancelled: true };
      }
      return res;
    });
  });

  r.post('/api/mcus/:mcu/conferences/:conf/move', { perm: 'console' }, ({ req, params, body }) => {
    need(body, 'from');
    const list = parseIds(body);
    return hub.act(actCtx(req, params, 'participant.move', { from: body.from, ids: list }), async (a) => {
      hub.forgetRetainedParticipants(params.mcu, String(body.from), list);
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
      const { items } = await a.listAllParticipants(params.conf);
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
