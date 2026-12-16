// Stateful imitation of a Vinteo 2.42 server for tests and offline UI work.
// Response shapes follow what a real 2.42.11 server returned on 2026-10-29:
//  - POST /api/v1/auth/jwt -> 201 {status, data:{token, refreshToken}}
//  - GET /api/v1/conferences -> data:{total, conferences:[{number:"1000", description, active, participants:{total,online}}]}
//  - GET /api/v1/layout/:c   -> data:{layout:{mosaic, preset, positions[150] ("auto"), positionsCanBecomeLecturer[150], nowOnScreen}}
//  - GET /api/v1/participants/:c -> data:{total, participants:[...], totalOnline}
//  - v2 endpoints return bare JSON (no {status,data} envelope)
// Participant fields (params.mic/camera/audio/video, requestWord, isLecturer...) follow the API docs.
import http from 'node:http';

export function fakeJwt(expSecondsFromNow = 3600, tag = 'a') {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  return `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ exp: Math.floor(Date.now() / 1000) + expSecondsFromNow, tag })}.sig`;
}

const ACCOUNTS = [
  { number: '101', description: 'Phòng họp Tầng 12', type: 'H323', ldapInfo: 'CN=Phong hop T12,OU=Văn phòng,OU=Tổng công ty,DC=corp,DC=local' },
  { number: '102', description: 'Phòng Ban Giám đốc', type: 'SIP', ldapInfo: 'CN=BGD,OU=Ban Giám đốc,OU=Tổng công ty,DC=corp,DC=local' },
  { number: '103', description: 'Hội trường A', type: 'H323', ldapInfo: 'CN=Hoi truong A,OU=Văn phòng,OU=Tổng công ty,DC=corp,DC=local' },
  { number: '201', description: 'CN Hải Phòng', type: 'H323', ldapInfo: 'CN=CN Hai Phong,OU=Miền Bắc,OU=Chi nhánh,OU=Tổng công ty,DC=corp,DC=local' },
  { number: '301', description: 'CN Đà Nẵng', type: 'H323', ldapInfo: 'CN=CN Da Nang,OU=Miền Trung,OU=Chi nhánh,OU=Tổng công ty,DC=corp,DC=local' },
  { number: '512', description: 'Đỗ Ngọc Anh', type: 'SIP', ldapInfo: 'CN=Do Ngoc Anh,OU=Nhóm BA,OU=Nhóm Lập trình,OU=Khối Công nghệ,OU=Tổng công ty,DC=corp,DC=local' },
  { number: '514', description: 'Bùi Thanh Tâm', type: 'SIP', ldapInfo: 'CN=Bui Thanh Tam,OU=Nhóm Thiết kế,OU=Nhóm Lập trình,OU=Khối Công nghệ,OU=Tổng công ty,DC=corp,DC=local' },
  { number: '105', description: 'nam', type: 'H323', ldapInfo: '' },
];

const part = (number, extra = {}) => {
  const a = ACCOUNTS.find((x) => x.number === number) || { description: number, type: 'SIP' };
  return {
    id: number, number, displayName: a.description, watermark: a.description, type: a.type, isOnline: true,
    shots: [`/conferences/screenShot/1000/${number}/in?1.jpg`], volume: 90, requestWord: false, isLecturer: false, isModerator: false,
    params: { duration: 65, txFPS: 25, rxFPS: 30, txBitrate: 1500, rxBitrate: 1800, txResolution: '1280x720', rxResolution: '1920x1080', mic: true, camera: true, audio: true, video: true },
    ...extra,
  };
};

export function initialState() {
  const positions = () => Array(150).fill('auto');
  const nowIso = new Date().toISOString();
  const hourAgoIso = new Date(Date.now() - 3600_000).toISOString();
  return {
    conferences: {
      1000: { number: '1000', description: 'Giao ban Tổng công ty', active: true, locked: false, recording: false, webcast: false, presentation: false, lecturerMode: false,
        settings: { mosaic: '4', pin: 123456, streamPort: 2000, locked: false, audioChannels: 2, maxBandwidthTx: 2048, maxBandwidthRx: 2048 },
        participants: [part('102', { isLecturer: true, isModerator: true }), part('101'), part('103', { params: { ...part('103').params, mic: false } }), part('201', { requestWord: true })],
        layout: { mosaic: '4', preset: null, positions: Object.assign(positions(), { 0: '102', 1: '101' }), positionsCanBecomeLecturer: Array(150).fill(1), nowOnScreen: [] } },
      1001: { number: '1001', description: 'Test_Conf_2 (Temporary)', active: false, locked: false, recording: false, webcast: false, presentation: false, lecturerMode: false,
        settings: { mosaic: '105', pin: null, locked: false, audioChannels: 2, maxBandwidthTx: 2048, maxBandwidthRx: 2048 }, participants: [],
        layout: { mosaic: '105', preset: null, positions: positions(), positionsCanBecomeLecturer: Array(150).fill(1), nowOnScreen: [] } },
    },
    recordings: [
      { id: 'rec_1000_01', name: 'Giao ban Tổng công ty - Sáng nay.mp4', conference: '1000', file: 'rec_1000_01.mp4', size: 148 * 1024 * 1024, duration: 1845, date: hourAgoIso, createdAt: hourAgoIso },
      { id: 'rec_1000_02', name: 'Họp kỹ thuật hạ tầng MCU.mp4', conference: '1000', file: 'rec_1000_02.mp4', size: 86 * 1024 * 1024, duration: 960, date: nowIso, createdAt: nowIso },
    ],
    cdr: [
      { id: 'cdr_1', conference: '1000', number: '102', name: 'Phòng Ban Giám đốc', protocol: 'SIP', startTime: hourAgoIso, endTime: nowIso, duration: 3600, status: 'completed' },
      { id: 'cdr_2', conference: '1000', number: '101', name: 'Phòng họp Tầng 12', protocol: 'H323', startTime: hourAgoIso, endTime: nowIso, duration: 3540, status: 'completed' },
      { id: 'cdr_3', conference: '1000', number: '201', name: 'CN Hải Phòng', protocol: 'H323', startTime: hourAgoIso, endTime: nowIso, duration: 2910, status: 'completed' },
    ],
  };
}

export async function startMockVinteo({ state = initialState() } = {}) {
  const S = { calls: [], logins: 0, refreshes: 0, validAccess: new Set(), validRefresh: new Set(), expireNextAccess: false, data: state };
  if (!Array.isArray(S.data.recordings)) S.data.recordings = [];
  if (!Array.isArray(S.data.cdr)) S.data.cdr = [];

  const json = (res, code, obj, headers = {}) => { res.writeHead(code, { 'Content-Type': 'application/json', ...headers }); res.end(JSON.stringify(obj)); };
  const ok = (res, data, code = 200, headers) => json(res, code, { status: 'success', data }, headers);
  const fail = (res, code, message) => json(res, code, { status: 'error', message });
  const issue = (res, code) => {
    const token = fakeJwt(3600, `t${S.logins + S.refreshes}`); const refreshToken = `r-${Math.random().toString(36).slice(2)}`;
    S.validAccess.add(token); S.validRefresh.add(refreshToken); ok(res, { token, refreshToken }, code);
  };
  const conf = (n) => S.data.conferences[String(n)];
  const listRow = (c) => ({ number: c.number, description: c.description, active: c.active, locked: !!c.locked, recording: !!c.recording, webcast: !!c.webcast, lecturerMode: !!c.lecturerMode, internal: false, temporary: false, shutdown: true,
    settings: c.settings,
    participants: { total: c.participants.length, online: c.participants.filter((p) => p.isOnline).length }, schedules: null });
  const confDetail = (c) => { const { participants, layout, ...rest } = c; return rest; };
  const setParams = (c, ids, key, val) => c.participants.forEach((p) => { if (ids.includes(p.id)) p.params[key] = val; });

  const server = http.createServer(async (req, res) => {
    const chunks = []; for await (const ch of req) chunks.push(ch);
    const text = Buffer.concat(chunks).toString('utf8');
    let body; try { body = text ? JSON.parse(text) : undefined; } catch { return fail(res, 422, 'Invalid json'); }
    const url = new URL(req.url, 'http://x'); const path = url.pathname; const M = req.method; const auth = req.headers.authorization;
    S.calls.push({ method: M, path, body, auth, apiKey: req.headers['x-api-key'] });

    if (M === 'GET' && path === '/client') {
      const confParam = String(url.searchParams.get('conference') || '').replace(/[<>"'&]/g, '');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end(`<!doctype html><html lang="vi"><head><meta charset="utf-8"><style>body{margin:0;height:100vh;display:flex;align-items:center;justify-content:center;background:#0f172a;color:#e2e8f0;font-family:system-ui,sans-serif;text-align:center;padding:16px;box-sizing:border-box}.card{max-width:340px;padding:18px;border:1px solid #334155;background:#1e293b;border-radius:4px}.badge{display:inline-block;font-size:11px;font-weight:700;padding:2px 8px;background:#0369a1;color:#fff;margin-bottom:8px}h3{margin:0 0 6px;font-size:14px}p{margin:0;font-size:12px;color:#94a3b8;line-height:1.5}</style></head><body><div class="card"><div class="badge">CHẾ ĐỘ MÔ PHỎNG</div><h3>Giám sát phòng #${confParam || '—'}</h3><p>Luồng video WebRTC chỉ phát trực tiếp khi kết nối với máy chủ Vinteo MCU thật.</p></div></body></html>`);
    }

    if (M === 'POST' && path === '/api/v1/auth/jwt') {
      if (body?.username === 'admin' && body?.password === 'pw') { S.logins++; return issue(res, 201); }
      return fail(res, 401, 'Invalid credentials');
    }
    if (M === 'GET' && path === '/api/v1/auth/refresh') {
      const t = (auth || '').replace('Bearer ', '');
      if (!S.validRefresh.has(t)) return fail(res, 401, 'bad refresh');
      S.validRefresh.delete(t); S.refreshes++; return issue(res, 200);
    }
    if (req.headers['x-api-key'] !== 'KEY123') {
      const t = (auth || '').replace('Bearer ', '');
      if (S.expireNextAccess) { S.expireNextAccess = false; S.validAccess.delete(t); }
      if (!S.validAccess.has(t)) return fail(res, 401, 'Token expired');
    }

    let m;
    if (M === 'GET' && (m = path.match(/^\/conferences\/screenShot\/(\d+)\/(\w+)\/in$/))) { res.writeHead(200, { 'Content-Type': 'image/jpeg' }); return res.end(Buffer.from([0xff, 0xd8, 0xff, 0xe0])); }
    if (M === 'GET' && path === '/api/v1/version') return ok(res, { version: '2.42.11' });
    if (M === 'GET' && path === '/api/v1/conferences') {
      const rows = Object.values(S.data.conferences).map(listRow);
      return ok(res, { total: rows.length, conferences: rows }, 200, { 'X-Total-Count': String(rows.length) });
    }
    if (M === 'POST' && path === '/api/v1/conferences') {
      if (!body?.description) return json(res, 422, { status: 'fail', data: { description: 'description is required' } });
      const number = String(body.number || 1000 + Object.keys(S.data.conferences).length);
      S.data.conferences[number] = { number, description: body.description, active: false, locked: false, recording: false, webcast: false, presentation: false, lecturerMode: false,
        settings: { mosaic: body.mosaic || '105', pin: body.pin ?? null, locked: false }, participants: [], layout: { mosaic: body.mosaic || '105', preset: null, positions: Array(150).fill('auto'), positionsCanBecomeLecturer: Array(150).fill(1), nowOnScreen: [] } };
      return ok(res, { conference: confDetail(S.data.conferences[number]) }, 201);
    }
    if ((m = path.match(/^\/api\/v1\/conference\/(\w+)$/))) {
      const c = conf(m[1]); if (!c) return fail(res, 404, 'Conference not found');
      if (M === 'GET') return ok(res, { conference: confDetail(c) });
      if (M === 'PATCH') {
        if (body?.description != null) c.description = String(body.description);
        if (body?.locked != null) { c.locked = Boolean(body.locked); c.settings = { ...c.settings, locked: Boolean(body.locked) }; }
        if (body?.pin !== undefined) c.settings = { ...c.settings, pin: body.pin };
        if (body?.mosaic != null) { c.settings = { ...c.settings, mosaic: String(body.mosaic) }; c.layout.mosaic = String(body.mosaic); }
        if (body?.audioChannels != null) { c.audioChannels = Number(body.audioChannels); c.settings = { ...c.settings, audioChannels: Number(body.audioChannels) }; }
        if (body?.maxBandwidthTx != null) { c.maxBandwidthTx = Number(body.maxBandwidthTx); c.settings = { ...c.settings, maxBandwidthTx: Number(body.maxBandwidthTx) }; }
        if (body?.maxBandwidthRx != null) { c.maxBandwidthRx = Number(body.maxBandwidthRx); c.settings = { ...c.settings, maxBandwidthRx: Number(body.maxBandwidthRx) }; }
        if (body?.imageOverlay !== undefined) { c.imageOverlay = body.imageOverlay; c.settings = { ...c.settings, imageOverlay: body.imageOverlay }; }
        return ok(res, { conference: confDetail(c) });
      }
      if (M === 'DELETE') { delete S.data.conferences[m[1]]; return ok(res, {}); }
    }
    if (M === 'GET' && (m = path.match(/^\/api\/v1\/participants\/(\w+)$/))) {
      const c = conf(m[1]); if (!c) return fail(res, 404, 'Conference not found');
      return ok(res, { total: c.participants.length, participants: c.active ? c.participants : c.participants.map((p) => ({ ...p, isOnline: false })), maxParticipants: 0, totalOnline: c.participants.filter((p) => p.isOnline).length }, 200, { 'X-Total-Count': String(c.participants.length) });
    }
    if ((m = path.match(/^\/api\/v1\/layout\/(\w+)$/))) {
      const c = conf(m[1]); if (!c) return fail(res, 404, 'Conference not found');
      if (M === 'GET') return ok(res, { layout: c.layout });
      if (M === 'POST') {
        if (!body?.mosaic || !Array.isArray(body.positions)) return json(res, 422, { status: 'fail', data: { positions: 'required' } });
        const positions = Array(150).fill('auto'); body.positions.forEach((p, i) => { positions[i] = p; });
        c.layout = { ...c.layout, mosaic: String(body.mosaic), positions, positionsCanBecomeLecturer: body.positionsCanBecomeLecturer ?? c.layout.positionsCanBecomeLecturer };
        c.settings.mosaic = String(body.mosaic);
        return ok(res, {}, 201);
      }
    }
    if (M === 'GET' && (m = path.match(/^\/api\/v1\/participant\/(\w+)\/(\w+)$/))) {
      const p = conf(m[1])?.participants.find((x) => x.id === m[2]); return p ? ok(res, { participant: p }) : fail(res, 404, 'not found');
    }
    if (M === 'DELETE' && (m = path.match(/^\/api\/v1\/participant\/(\w+)\/(.+)$/))) {
      const c = conf(m[1]); if (!c) return fail(res, 404, 'Conference not found');
      c.participants = c.participants.filter((p) => p.id !== decodeURIComponent(m[2]));
      c.layout.positions = c.layout.positions.map((x) => (x === decodeURIComponent(m[2]) ? 'auto' : x));
      return ok(res, {});
    }
    if (M === 'GET' && path === '/api/v1/accounts') {
      const rows = ACCOUNTS.map((a) => ({ ...a, addressBookContact: null, VoIPSecret: 'secret', email: '', source: a.ldapInfo ? 'ldap' : 'local', groups: [], settings: { bandwidth: 2048 }, status: null }));
      return ok(res, { accounts: rows }, 200, { 'X-Total-Count': String(rows.length) });
    }
    if (M === 'GET' && path === '/api/v1/records') {
      const q = String(url.searchParams.get('search') || '').trim().toLowerCase();
      const filtered = q
        ? S.data.recordings.filter((r) => `${r.name} ${r.conference} ${r.file}`.toLowerCase().includes(q))
        : S.data.recordings;
      const offset = Math.max(0, Number(url.searchParams.get('offset')) || 0);
      const limit = Math.max(1, Number(url.searchParams.get('limit')) || 100);
      const page = filtered.slice(offset, offset + limit);
      return ok(res, { records: page, total: filtered.length }, 200, { 'X-Total-Count': String(filtered.length) });
    }
    if (M === 'DELETE' && (m = path.match(/^\/api\/v1\/record\/(.+)$/))) {
      const recId = decodeURIComponent(m[1]);
      const before = S.data.recordings.length;
      S.data.recordings = S.data.recordings.filter((r) => String(r.id) !== recId);
      if (S.data.recordings.length === before) return fail(res, 404, 'Recording not found');
      return ok(res, {});
    }
    if (M === 'GET' && (m = path.match(/^\/api\/v2\/recordings\/downloadSource\/(.+)$/))) {
      const recId = decodeURIComponent(m[1]);
      const rec = S.data.recordings.find((r) => String(r.id) === recId);
      if (!rec) return fail(res, 404, 'Recording not found');
      const payload = Buffer.from(`VINTEO-SIM-RECORDING:${rec.id}`);
      res.writeHead(200, { 'Content-Type': 'video/mp4', 'Content-Length': String(payload.length) });
      return res.end(payload);
    }
    if (M === 'GET' && path === '/api/v2/cdr/records') {
      const q = String(url.searchParams.get('search') || '').trim().toLowerCase();
      const filtered = q
        ? S.data.cdr.filter((r) => `${r.conference} ${r.number} ${r.name} ${r.protocol}`.toLowerCase().includes(q))
        : S.data.cdr;
      const offset = Math.max(0, Number(url.searchParams.get('offset')) || 0);
      const limit = Math.max(1, Number(url.searchParams.get('limit')) || 50);
      return json(res, 200, { records: filtered.slice(offset, offset + limit), total: filtered.length });
    }
    if ((m = path.match(/^\/api\/v2\/conferences\/([^/]+)\/connections\/([^/]+)$/))) {
      const c = conf(decodeURIComponent(m[1]));
      if (!c) return fail(res, 404, 'Conference not found');
      const pid = decodeURIComponent(m[2]);
      if (M === 'POST') {
        const existing = c.participants.find((p) => p.id === pid);
        if (existing) existing.isOnline = true;
        else c.participants.push(part(pid, { isOnline: true }));
        return json(res, 200, { ok: true, admitted: pid });
      }
      if (M === 'DELETE') {
        c.participants = c.participants.filter((p) => p.id !== pid);
        return json(res, 200, { ok: true, rejected: pid });
      }
    }
    if (M === 'PATCH' && (m = path.match(/^\/api\/v2\/spectators\/([^/]+)$/))) {
      const c = conf(decodeURIComponent(m[1]));
      if (!c) return fail(res, 404, 'Conference not found');
      return json(res, 200, { ok: true, conference: c.number, ...(body || {}) });
    }
    if (M === 'GET' && path === '/api/v2/system/licenses') {
      const online = Object.values(S.data.conferences).reduce((sum, c) => sum + c.participants.filter((p) => p.isOnline).length, 0);
      return json(res, 200, {
        type: 'static',
        fullHd: { used: online, total: 20 },
        hd: { used: 0, total: 40 },
        sd: { used: 0, total: 60 },
        webRtc720: { used: 0, total: 30 },
        spectator: { used: 0, total: 100 },
      });
    }
    if (M === 'GET' && path === '/api/v2/webhooks/events/types') return json(res, 200, ['*', 'participant.connected', 'participant.disconnected']);
    if (M === 'POST' && path === '/api/v2/webhooks/subscribers') return json(res, 201, { id: 7, ...body });

    if (M === 'POST' && path.startsWith('/api/v1/')) {
      const action = path.slice(8);
      const c = body?.conference != null ? conf(body.conference) : null;
      const ids = (body?.participants || []).map((p) => (typeof p === 'object' ? p.number ?? p.participant : p)).map(String);
      if (body?.conference != null && !c) return fail(res, 404, 'Conference not found');
      switch (action) {
        case 'start_conference': c.active = true; break;
        case 'stop_conference': c.active = false; c.recording = false; c.participants.forEach((p) => { p.isOnline = false; }); break;
        case 'start_recording': c.recording = true; break;
        case 'stop_recording': c.recording = false; break;
        case 'enable_mic': setParams(c, ids, 'mic', true); break;
        case 'disable_mic': setParams(c, ids, 'mic', false); break;
        case 'enable_camera': setParams(c, ids, 'camera', true); break;
        case 'disable_camera': setParams(c, ids, 'camera', false); break;
        case 'enable_audio': setParams(c, ids, 'audio', true); break;
        case 'disable_audio': setParams(c, ids, 'audio', false); break;
        case 'enable_video': setParams(c, ids, 'video', true); break;
        case 'disable_video': setParams(c, ids, 'video', false); break;
        case 'enable_presentation': c.presentation = true; break;
        case 'disable_presentation': c.presentation = false; break;
        case 'enable_webcast': c.webcast = true; break;
        case 'disable_webcast': c.webcast = false; break;
        case 'enable_lecturer_mode': c.lecturerMode = true; break;
        case 'disable_lecturer_mode': c.lecturerMode = false; break;
        case 'mosaic':
          if (body?.mosaic != null) {
            c.layout.mosaic = String(body.mosaic);
            c.settings.mosaic = String(body.mosaic);
          }
          break;
        case 'disconnect': c.participants.forEach((p) => { if (ids.includes(p.id)) p.isOnline = false; }); break;
        case 'call': if (!c.active) return fail(res, 422, 'Conference is not active'); c.participants.forEach((p) => { if (ids.includes(p.id)) p.isOnline = true; }); break;
        case 'participants': for (const n of ids) if (!c.participants.some((p) => p.id === n)) c.participants.push(part(n, { isOnline: false })); break;
        case 'fast_call': if (!c.active) return fail(res, 422, 'Conference is not active'); c.participants.push(part(String(body.number), { displayName: String(body.number), type: body.type })); break;
        case 'appoint_lecturer':
          c.participants.forEach((p) => {
            const match = p.id === String(body.participant);
            p.isLecturer = match;
            if (match) p.requestWord = false;
          });
          break;
        case 'disappoint_lecturer': c.participants.forEach((p) => { if (p.id === String(body.participant)) p.isLecturer = false; }); break;
        case 'move': {
          for (const mv of body.participants) {
            const from = conf(mv.from); const p = from?.participants.find((x) => x.id === String(mv.participant));
            if (p) { from.participants = from.participants.filter((x) => x !== p); c.participants.push(p); }
          }
          break;
        }
        case 'message': case 'show_titer': break;
        default: return fail(res, 404, `unknown action ${action}`);
      }
      return ok(res, {}, 201);
    }
    return fail(res, 404, 'not found');
  });

  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    state: S,
    lastCall: (path) => [...S.calls].reverse().find((c) => c.path === path),
    close: () => new Promise((r) => { server.closeAllConnections?.(); server.close(r); }),
  };
}
