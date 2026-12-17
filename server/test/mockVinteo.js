// Stateful imitation of a Vinteo 2.42.4 server for tests and offline UI work.
// Full contract parity for Part 1, Part 2 (Gateways, Schedules, Webhooks v2, Accounts/Groups/AB, Users/API Keys),
// and Part 3 (Personal Layout, Show/Hide, Participant Settings, Watermark, Titer, Status Bar, Audio Channels,
// Recording Config/BulkDelete/Thumbnails/Conversions/Protocols, Webcast Config/Participation, Moderator, Chat,
// Diagnostic CDR, SIP BYE packets & CDR Reports).
import http from 'node:http';

export function fakeJwt(expSecondsFromNow = 3600, tag = 'a') {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  return `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ exp: Math.floor(Date.now() / 1000) + expSecondsFromNow, tag })}.sig`;
}

const BASE_ACCOUNTS = [
  { number: '101', description: 'Phòng họp Tầng 12', type: 'H323', ldapInfo: 'CN=Phong hop T12,OU=Văn phòng,OU=Tổng công ty,DC=corp,DC=local' },
  { number: '102', description: 'Phòng Ban Giám đốc', type: 'SIP', ldapInfo: 'CN=BGD,OU=Ban Giám đốc,OU=Tổng công ty,DC=corp,DC=local' },
  { number: '103', description: 'Hội trường A', type: 'H323', ldapInfo: 'CN=Hoi truong A,OU=Văn phòng,OU=Tổng công ty,DC=corp,DC=local' },
  { number: '201', description: 'CN Hải Phòng', type: 'H323', ldapInfo: 'CN=CN Hai Phong,OU=Miền Bắc,OU=Chi nhánh,OU=Tổng công ty,DC=corp,DC=local' },
  { number: '301', description: 'CN Đà Nẵng', type: 'H323', ldapInfo: 'CN=CN Da Nang,OU=Miền Trung,OU=Chi nhánh,OU=Tổng công ty,DC=corp,DC=local' },
  { number: '512', description: 'Đỗ Ngọc Anh', type: 'SIP', ldapInfo: 'CN=Do Ngoc Anh,OU=Nhóm BA,OU=Nhóm Lập trình,OU=Khối Công nghệ,OU=Tổng công ty,DC=corp,DC=local' },
  { number: '514', description: 'Bùi Thanh Tâm', type: 'SIP', ldapInfo: 'CN=Bui Thanh Tam,OU=Nhóm Thiết kế,OU=Nhóm Lập trình,OU=Khối Công nghệ,OU=Tổng công ty,DC=corp,DC=local' },
  { number: '105', description: 'Phòng họp Kỹ thuật', type: 'H323', ldapInfo: '' },
];

const REGION_SITES = [
  {
    ou: 'OU=Miền Bắc,OU=Chi nhánh,OU=Tổng công ty,DC=corp,DC=local',
    prefix: 'CN',
    places: [
      'Hà Nội', 'Quảng Ninh', 'Bắc Ninh', 'Thái Nguyên', 'Hải Dương', 'Nam Định', 'Ninh Bình',
      'Lào Cai', 'Yên Bái', 'Sơn La', 'Phú Thọ', 'Vĩnh Phúc', 'Hưng Yên', 'Thái Bình', 'Hà Nam',
      'Lạng Sơn', 'Cao Bằng', 'Tuyên Quang', 'Bắc Giang', 'Điện Biên', 'Hòa Bình', 'Bắc Kạn',
    ],
  },
  {
    ou: 'OU=Miền Trung,OU=Chi nhánh,OU=Tổng công ty,DC=corp,DC=local',
    prefix: 'CN',
    places: [
      'Thanh Hóa', 'Nghệ An', 'Hà Tĩnh', 'Quảng Bình', 'Quảng Trị', 'Thừa Thiên Huế',
      'Quảng Nam', 'Quảng Ngãi', 'Bình Định', 'Phú Yên', 'Khánh Hòa', 'Ninh Thuận',
      'Bình Thuận', 'Kon Tum', 'Gia Lai', 'Đắk Lắk', 'Đắk Nông', 'Lâm Đồng',
    ],
  },
  {
    ou: 'OU=Miền Nam,OU=Chi nhánh,OU=Tổng công ty,DC=corp,DC=local',
    prefix: 'CN',
    places: [
      'TP.HCM', 'Bình Dương', 'Đồng Nai', 'Bà Rịa - Vũng Tàu', 'Tây Ninh', 'Long An',
      'Tiền Giang', 'Bến Tre', 'Vĩnh Long', 'Cần Thơ', 'Đồng Tháp', 'An Giang',
      'Kiên Giang', 'Hậu Giang', 'Sóc Trăng', 'Bạc Liêu', 'Cà Mau', 'Trà Vinh',
    ],
  },
  {
    ou: 'OU=Ban Chuyên môn,OU=Tổng công ty,DC=corp,DC=local',
    prefix: 'Ban',
    places: [
      'Kế hoạch Tổng hợp', 'Tài chính Kế toán', 'Kỹ thuật Hạ tầng', 'An toàn Thông tin',
      'Pháp chế & Tuân thủ', 'Nhân sự & Đào tạo', 'Điều hành NOC', 'Chuyển đổi số',
      'Văn phòng Hội đồng', 'Kiểm soát Nội bộ',
    ],
  },
];

const ROOM_LABELS = ['Hội trường chính', 'Phòng họp A', 'Phòng họp B', 'Điểm cầu điều hành', 'Phòng giao ban'];

export function buildMockAccounts(extraEndpoints = 0) {
  const count = Math.max(0, Math.min(2000, Math.floor(Number(extraEndpoints) || 0)));
  if (count === 0) return BASE_ACCOUNTS.map((a) => ({ ...a }));

  const extra = [];
  const flatSites = [];
  for (const r of REGION_SITES) {
    for (const place of r.places) {
      flatSites.push({ ou: r.ou, prefix: r.prefix, place });
    }
  }

  for (let i = 0; i < count; i++) {
    const site = flatSites[i % flatSites.length];
    const round = Math.floor(i / flatSites.length);
    const num = String(2001 + i);
    const suffix = round === 0 ? '' : ` · ${ROOM_LABELS[(round - 1) % ROOM_LABELS.length]}`;
    const description = `${site.prefix} ${site.place}${suffix}`;
    const type = i % 7 === 0 ? 'WEBRTC' : i % 2 === 0 ? 'H323' : 'SIP';
    extra.push({
      number: num,
      description,
      type,
      ldapInfo: `CN=${num},${site.ou}`,
    });
  }
  return [...BASE_ACCOUNTS.map((a) => ({ ...a })), ...extra];
}

const makePart = (accountsByNum, number, extra = {}) => {
  const a = accountsByNum.get(String(number)) || { description: String(number), type: 'SIP' };
  return {
    id: String(number), number: String(number), displayName: a.description, watermark: a.description, type: a.type, isOnline: true, hidden: false,
    shots: [`/conferences/screenShot/1000/${number}/in?1.jpg`], volume: 90, requestWord: false, isLecturer: false, isModerator: false,
    settings: { txBandwidth: 2048, rxBandwidth: 2048, txResolution: '1280x720', rxResolution: '1920x1080', txFPS: 30, rxFPS: 30, inVolume: 100, outVolume: 100 },
    personalLayout: { mosaic: 'auto', positions: Array(150).fill('auto'), positionsCanBecomeLecturer: Array(150).fill(1), dontShowYourself: false },
    audioChannels: { listenChannel: '', speakChannel: '' },
    params: { duration: 65, txFPS: 25, rxFPS: 30, txBitrate: 1500, rxBitrate: 1800, txResolution: '1280x720', rxResolution: '1920x1080', mic: true, camera: true, audio: true, video: true },
    ...extra,
  };
};

export function initialState({ extraEndpoints = 0 } = {}) {
  const accounts = buildMockAccounts(extraEndpoints);
  const accountsByNum = new Map(accounts.map((a) => [a.number, a]));
  const part = (number, extra) => makePart(accountsByNum, number, extra);

  const positions = () => Array(150).fill('auto');
  const nowIso = new Date().toISOString();
  const hourAgoIso = new Date(Date.now() - 3600_000).toISOString();

  const conf1000Parts = [
    part('102', { isLecturer: true, isModerator: true }),
    part('101'),
    part('103', { params: { ...part('103').params, mic: false } }),
    part('201', { requestWord: true }),
  ];

  const conf1001Parts = [];

  if (accounts.length > BASE_ACCOUNTS.length) {
    const generated = accounts.slice(BASE_ACCOUNTS.length);
    const inMainCount = Math.floor(generated.length * 0.86);
    const inSecondCount = Math.min(24, Math.max(0, Math.floor((generated.length - inMainCount) * 0.5)));

    for (let i = 0; i < inMainCount; i++) {
      const a = generated[i];
      const online = i % 9 !== 0;
      const micOn = online && i % 3 === 0;
      const camOn = online && i % 7 !== 0;
      const isHighRes = i % 3 !== 2;
      const bitrate = !online ? 0 : isHighRes ? (i % 2 === 0 ? 1800 : 1500) : 1024;
      const rxRes = !online ? '' : isHighRes ? '1920x1080' : '1280x720';
      const txRes = !online ? '' : isHighRes ? '1280x720' : '960x540';
      const requestWord = online && (i === 4 || i === 19);
      conf1000Parts.push(
        part(a.number, {
          isOnline: online,
          requestWord,
          params: {
            duration: online ? 120 + (i * 37) % 3400 : 0,
            txFPS: online ? (isHighRes ? 30 : 25) : 0,
            rxFPS: online ? (isHighRes ? 30 : 25) : 0,
            txBitrate: bitrate,
            rxBitrate: bitrate ? Math.round(bitrate * 1.15) : 0,
            txResolution: txRes,
            rxResolution: rxRes,
            packetLoss: online && i % 17 === 0 ? Number(((i % 5) * 0.4 + 0.3).toFixed(1)) : 0,
            jitter: online ? (i % 13) + 2 : 0,
            mic: micOn,
            camera: camOn,
            audio: true,
            video: true,
          },
        })
      );
    }

    for (let i = inMainCount; i < inMainCount + inSecondCount; i++) {
      conf1001Parts.push(part(generated[i].number, { isOnline: false }));
    }
  }

  return {
    accounts,
    accountGroups: [
      { id: 'ag_1', name: 'Ban Giám đốc', description: 'Nhóm lãnh đạo cấp cao', accounts: ['102'] },
      { id: 'ag_2', name: 'Hội trường & Văn phòng', description: 'Các phòng họp trung tâm', accounts: ['101', '103'] },
    ],
    addressBook: [
      { id: 'ab_1', name: 'Đối tác VNPT SIP', number: '1000@sip.vnpt.local', protocol: 'SIP', description: 'Cổng kết nối liên tỉnh' },
      { id: 'ab_2', name: 'Điểm cầu Dự phòng H.323', number: '10.20.30.40', protocol: 'H323', description: 'Trung tâm dữ liệu DR' },
    ],
    gateways: [
      { id: 'gw_1', name: 'SIP Trunk Trung tâm', protocol: 'SIP', address: '10.10.1.25', port: 5060, status: 'active', enabled: true, prefix: '9', bandwidth: 4096, activeCalls: 4, maxCalls: 60, tls: true },
      { id: 'gw_2', name: 'H.323 Gatekeeper', protocol: 'H323', address: '10.10.1.30', port: 1720, status: 'active', enabled: true, prefix: '8', bandwidth: 2048, activeCalls: 2, maxCalls: 40, tls: false },
    ],
    schedules: [
      { id: 'sch_mcu_1', conference: '1000', description: 'Giao ban đầu tuần MCU', startTime: new Date(Date.now() + 86400_000).toISOString(), endTime: new Date(Date.now() + 90000_000).toISOString(), repeat: 'weekly', enabled: true, temporary: false, mosaic: '4' },
    ],
    webhooks: [
      { id: 'wh_1', name: 'NOC Alert Hook', url: 'https://noc.corp.local/vinteo-hook', events: ['conference.started', 'conference.stopped', 'participant.connected'], enabled: true, lastStatus: 200, lastTriggeredAt: Date.now() - 120_000 },
    ],
    webhookEvents: [
      { id: 'we_1', subscriberId: 'wh_1', type: 'conference.started', url: 'https://noc.corp.local/vinteo-hook', status: 200, delivered: true, createdAt: hourAgoIso, error: null },
      { id: 'we_2', subscriberId: 'wh_1', type: 'participant.connected', url: 'https://noc.corp.local/vinteo-hook', status: 200, delivered: true, createdAt: nowIso, error: null },
    ],
    mcuUsers: [
      { id: 'u_mcu_1', username: 'admin', name: 'Vinteo System Admin', email: 'admin@vinteo.local', role: 'admin', enabled: true, createdAt: hourAgoIso },
      { id: 'u_mcu_2', username: 'operator01', name: 'Trực vận hành MCU', email: 'ops@vinteo.local', role: 'operator', enabled: true, createdAt: nowIso },
    ],
    mcuApiKeys: [
      { id: 'ak_mcu_1', name: 'Ops Console Integration', description: 'Khóa kết nối bảng điều hành', prefix: 'v2k_prod_91...', scopes: ['conferences:write', 'webhooks:read'], enabled: true, expiresAt: null, createdAt: hourAgoIso },
    ],
    conferences: {
      1000: {
        number: '1000', description: 'Giao ban Tổng công ty', active: true, openConference: true, allowAnonymousCalls: true,
        recording: false, webcast: false, presentation: false, lecturerMode: false,
        settings: {
          mosaic: '4', pin: '123456', streamPort: 2000, openConference: true, allowAnonymousCalls: true,
          anonymousBandwidth: 2048, anonymousResolution: '1280x720', anonymousFPS: 30,
          micOff: false, reCall: true, displayWatermark: true, showSelfVideo: false,
          recordingIndication: true, autoLayout: true, cropVideo: false,
        },
        audioChannels: { enabled: true, channels: [{ id: 'vi', name: 'Tiếng Việt (Gốc)', code: 'vi', enabled: true }, { id: 'en', name: 'English (Phiên dịch)', code: 'en', enabled: true }] },
        recordingConfig: { resolution: '1920x1080', fps: 30, bitrate: 2048, layout: 'auto', autoRecord: false, includePresentation: true, recordAudioOnly: false, prefix: 'giaoban' },
        webcastConfig: { enabled: false, mode: 'hls', hlsEnabled: true, hlsUrl: 'https://mcu.local/hls/1000/index.m3u8', rtmpUrl: '', rtmpKey: '', rtspUrl: '', youtubeUrl: '', youtubeKey: '', resolution: '1280x720', bitrate: 2048, fps: 30, allowParticipationRequests: true },
        webcastRequests: [{ account: 'guest_web_01', displayName: 'Khán giả Webcast #01', requestedAt: nowIso, status: 'pending' }],
        moderatorConfig: { conference: '1000', moderator: '102', moderators: ['102'], allowSelfModerate: false },
        chatMessages: [{ id: 'msg_1', sender: '102', senderName: 'Phòng Ban Giám đốc', message: 'Đề nghị các điểm cầu kiểm tra âm thanh trước khi bắt đầu.', createdAt: hourAgoIso }],
        participants: conf1000Parts,
        layout: { mosaic: '4', preset: null, positions: Object.assign(positions(), { 0: '102', 1: '101' }), positionsCanBecomeLecturer: Array(150).fill(1), nowOnScreen: [] },
      },
      1001: {
        number: '1001', description: 'Phòng họp Dự phòng (Tạm)', active: false, openConference: true, allowAnonymousCalls: true,
        recording: false, webcast: false, presentation: false, lecturerMode: false,
        settings: {
          mosaic: '105', pin: null, openConference: true, allowAnonymousCalls: true,
          anonymousBandwidth: 2048, anonymousResolution: '1280x720', anonymousFPS: 30,
          micOff: false, reCall: false, displayWatermark: true, showSelfVideo: false,
          recordingIndication: true, autoLayout: true, cropVideo: false,
        },
        audioChannels: { enabled: false, channels: [] },
        recordingConfig: { resolution: '1280x720', fps: 25, bitrate: 1500, layout: 'auto', autoRecord: false, includePresentation: true, recordAudioOnly: false, prefix: '' },
        webcastConfig: { enabled: false, mode: 'hls', hlsEnabled: false, rtmpUrl: '', rtmpKey: '', rtspUrl: '', youtubeUrl: '', youtubeKey: '', resolution: '1280x720', bitrate: 1500, fps: 25, allowParticipationRequests: false },
        webcastRequests: [],
        moderatorConfig: { conference: '1001', moderator: null, moderators: [], allowSelfModerate: false },
        chatMessages: [],
        participants: conf1001Parts,
        layout: { mosaic: '105', preset: null, positions: positions(), positionsCanBecomeLecturer: Array(150).fill(1), nowOnScreen: [] },
      },
    },
    recordings: [
      { id: 'rec_1000_01', name: 'Giao ban Tổng công ty - Sáng nay.mp4', description: 'Giao ban Tổng công ty - Sáng nay', conference: '1000', conferenceNumber: '1000', file: 'rec_1000_01.mp4', size: 148 * 1024 * 1024, fileSize: 148 * 1024 * 1024, duration: 1845, date: hourAgoIso, createdAt: hourAgoIso, hasThumbnail: true },
      { id: 'rec_1000_02', name: 'Họp kỹ thuật hạ tầng MCU.mp4', description: 'Họp kỹ thuật hạ tầng MCU', conference: '1000', conferenceNumber: '1000', file: 'rec_1000_02.mp4', size: 86 * 1024 * 1024, fileSize: 86 * 1024 * 1024, duration: 960, date: nowIso, createdAt: nowIso, hasThumbnail: true },
    ],
    recordingConversions: {
      rec_1000_01: [{ id: 'conv_1', recordingId: 'rec_1000_01', format: 'mp4', resolution: '1280x720', status: 'completed', progress: 100, createdAt: nowIso, fileSize: 72 * 1024 * 1024 }],
    },
    recordingProtocols: {
      rec_1000_01: [{ id: 'prot_1', recordingId: 'rec_1000_01', name: 'Biên bản điểm danh hội nghị #1000.txt', type: 'attendance', createdAt: nowIso, size: 4096 }],
    },
    cdr: [
      { id: 'cdr_1', conference: '1000', conferenceNumber: '1000', number: '102', name: 'Phòng Ban Giám đốc', callerName: 'Phòng Ban Giám đốc', callerNumber: '102', protocol: 'SIP', startTime: hourAgoIso, endTime: nowIso, duration: 3600, status: 'completed', disconnectCause: 'Normal Clearing', hangupCode: 16, txResolution: '1920x1080', rxResolution: '1920x1080', txBitrate: 2048, rxBitrate: 2048, packetsVideoLostTx: 0, packetsVideoLostRx: 2, hasByePacket: true },
      { id: 'cdr_2', conference: '1000', conferenceNumber: '1000', number: '101', name: 'Phòng họp Tầng 12', callerName: 'Phòng họp Tầng 12', callerNumber: '101', protocol: 'H323', startTime: hourAgoIso, endTime: nowIso, duration: 3540, status: 'completed', disconnectCause: 'Normal Clearing', hangupCode: 16, txResolution: '1280x720', rxResolution: '1920x1080', txBitrate: 1536, rxBitrate: 1800, packetsVideoLostTx: 4, packetsVideoLostRx: 1, hasByePacket: true },
      { id: 'cdr_3', conference: '1000', conferenceNumber: '1000', number: '201', name: 'CN Hải Phòng', callerName: 'CN Hải Phòng', callerNumber: '201', protocol: 'SIP', startTime: hourAgoIso, endTime: nowIso, duration: 2910, status: 'completed', disconnectCause: 'Network Timeout (408)', hangupCode: 102, txResolution: '1280x720', rxResolution: '1280x720', txBitrate: 1024, rxBitrate: 980, packetsVideoLostTx: 45, packetsVideoLostRx: 62, hasByePacket: true },
    ],
    cdrReports: [
      { id: 'rep_1', name: 'Báo cáo CDR tuần hiện tại', format: 'csv', from: hourAgoIso.slice(0, 10), to: nowIso.slice(0, 10), status: 'ready', createdAt: nowIso, size: 12480 },
    ],
  };
}

export async function startMockVinteo({ extraEndpoints = 0, state = initialState({ extraEndpoints }) } = {}) {
  const S = { calls: [], logins: 0, refreshes: 0, validAccess: new Set(), validRefresh: new Set(), expireNextAccess: false, data: state };
  if (!Array.isArray(S.data.accounts)) S.data.accounts = BASE_ACCOUNTS.map((a) => ({ ...a }));
  if (!Array.isArray(S.data.recordings)) S.data.recordings = [];
  if (!Array.isArray(S.data.cdr)) S.data.cdr = [];
  const getAccountsMap = () => new Map(S.data.accounts.map((a) => [String(a.number), a]));
  const part = (number, extra) => makePart(getAccountsMap(), number, extra);

  const json = (res, code, obj, headers = {}) => { res.writeHead(code, { 'Content-Type': 'application/json', ...headers }); res.end(JSON.stringify(obj)); };
  const ok = (res, data, code = 200, headers) => json(res, code, { status: 'success', data }, headers);
  const fail = (res, code, message) => json(res, code, { status: 'error', message });
  const issue = (res, code) => {
    const token = fakeJwt(3600, `t${S.logins + S.refreshes}`); const refreshToken = `r-${Math.random().toString(36).slice(2)}`;
    S.validAccess.add(token); S.validRefresh.add(refreshToken); ok(res, { token, refreshToken }, code);
  };
  const conf = (n) => S.data.conferences[String(n)];
  const listRow = (c) => ({
    number: c.number, description: c.description, active: c.active,
    openConference: c.openConference !== false, allowAnonymousCalls: c.allowAnonymousCalls !== false,
    recording: !!c.recording, webcast: !!c.webcast, presentation: !!c.presentation, lecturerMode: !!c.lecturerMode,
    internal: false, temporary: false, shutdown: true,
    settings: c.settings,
    participants: { total: c.participants.length, online: c.participants.filter((p) => p.isOnline).length }, schedules: null,
  });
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
    // Snapshot
    if (M === 'GET' && (m = path.match(/^\/conferences\/screenShot\/([^/]+)\/([^/]+)\/(in|out)$/))) {
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="#0f172a"/><text x="160" y="95" text-anchor="middle" fill="#38bdf8" font-family="sans-serif" font-size="14">Snapshot #${m[1]} / ${m[2]} (${m[3]})</text></svg>`;
      res.writeHead(200, { 'Content-Type': 'image/svg+xml; charset=utf-8' });
      return res.end(svg);
    }
    if (M === 'GET' && path === '/api/v1/version') return ok(res, { version: '2.42.4' });

    // Conferences v1
    if (M === 'GET' && path === '/api/v1/conferences') {
      const rows = Object.values(S.data.conferences).map(listRow);
      return ok(res, { total: rows.length, conferences: rows }, 200, { 'X-Total-Count': String(rows.length) });
    }
    if (M === 'POST' && path === '/api/v1/conferences') {
      if (!body?.description) return json(res, 422, { status: 'fail', data: { description: 'description is required' } });
      const number = String(body.number || 1000 + Object.keys(S.data.conferences).length);
      S.data.conferences[number] = {
        number, description: body.description, active: false, openConference: true, allowAnonymousCalls: true,
        recording: false, webcast: false, presentation: false, lecturerMode: false,
        settings: { mosaic: body.mosaic || '105', pin: body.pin ?? null, openConference: true, allowAnonymousCalls: true, anonymousBandwidth: 2048, anonymousResolution: '1280x720', anonymousFPS: 30 },
        audioChannels: { enabled: false, channels: [] },
        recordingConfig: { resolution: '1920x1080', fps: 30, bitrate: 2048, layout: 'auto', autoRecord: false, includePresentation: true, recordAudioOnly: false, prefix: '' },
        webcastConfig: { enabled: false, mode: 'hls', hlsEnabled: false, resolution: '1280x720', bitrate: 2048, fps: 30, allowParticipationRequests: false },
        webcastRequests: [],
        moderatorConfig: { conference: number, moderator: null, moderators: [], allowSelfModerate: false },
        chatMessages: [],
        participants: [],
        layout: { mosaic: body.mosaic || '105', preset: null, positions: Array(150).fill('auto'), positionsCanBecomeLecturer: Array(150).fill(1), nowOnScreen: [] },
      };
      return ok(res, { conference: confDetail(S.data.conferences[number]) }, 201);
    }
    if ((m = path.match(/^\/api\/v1\/conference\/([^/]+)$/))) {
      const c = conf(decodeURIComponent(m[1])); if (!c) return fail(res, 404, 'Conference not found');
      if (M === 'GET') return ok(res, { conference: confDetail(c) });
      if (M === 'PATCH') {
        if (body?.description != null) c.description = String(body.description);
        if (body?.openConference !== undefined) { c.openConference = Boolean(body.openConference); c.settings = { ...c.settings, openConference: Boolean(body.openConference) }; }
        if (body?.allowAnonymousCalls !== undefined) { c.allowAnonymousCalls = Boolean(body.allowAnonymousCalls); c.settings = { ...c.settings, allowAnonymousCalls: Boolean(body.allowAnonymousCalls) }; }
        if (body?.pin !== undefined) c.settings = { ...c.settings, pin: body.pin };
        if (body?.mosaic != null) { c.settings = { ...c.settings, mosaic: String(body.mosaic) }; c.layout.mosaic = String(body.mosaic); }
        for (const k of ['anonymousBandwidth', 'anonymousResolution', 'anonymousFPS', 'micOff', 'reCall', 'displayWatermark', 'showSelfVideo', 'recordingIndication', 'autoLayout', 'cropVideo']) {
          if (body?.[k] !== undefined) { c[k] = body[k]; c.settings = { ...c.settings, [k]: body[k] }; }
        }
        return ok(res, { conference: confDetail(c) });
      }
      if (M === 'DELETE') { delete S.data.conferences[decodeURIComponent(m[1])]; return ok(res, {}); }
    }

    // PIN generator v2
    if (M === 'GET' && path === '/api/v2/conferences/pin') {
      const pin = String(100000 + Math.floor(Math.random() * 900000));
      return json(res, 200, { pin });
    }

    // Room Audio Channels v2
    if ((m = path.match(/^\/api\/v2\/conference\/([^/]+)\/audioChannels$/))) {
      const c = conf(decodeURIComponent(m[1])); if (!c) return fail(res, 404, 'Conference not found');
      if (M === 'GET') return json(res, 200, c.audioChannels || { enabled: false, channels: [] });
      if (M === 'PATCH') { c.audioChannels = { ...(c.audioChannels || { enabled: false, channels: [] }), ...(body || {}) }; return json(res, 200, c.audioChannels); }
    }

    // Participant Audio Channels v2
    if ((m = path.match(/^\/api\/v2\/conference\/([^/]+)\/participant\/([^/]+)\/audioChannels$/))) {
      const c = conf(decodeURIComponent(m[1])); if (!c) return fail(res, 404, 'Conference not found');
      const p = c.participants.find((x) => x.id === decodeURIComponent(m[2])); if (!p) return fail(res, 404, 'Participant not found');
      if (M === 'GET') return json(res, 200, { ...(p.audioChannels || {}), availableChannels: c.audioChannels?.channels || [] });
      if (M === 'PATCH') { p.audioChannels = { ...(p.audioChannels || {}), ...(body || {}) }; return json(res, 200, { ...p.audioChannels, availableChannels: c.audioChannels?.channels || [] }); }
    }

    // Recording & Webcast config v1
    if ((m = path.match(/^\/api\/v1\/recording\/([^/]+)$/))) {
      const c = conf(decodeURIComponent(m[1])); if (!c) return fail(res, 404, 'Conference not found');
      if (M === 'GET') return ok(res, { recording: c.recordingConfig || {} });
      if (M === 'PATCH') { c.recordingConfig = { ...(c.recordingConfig || {}), ...(body || {}) }; return ok(res, { recording: c.recordingConfig }); }
    }
    if ((m = path.match(/^\/api\/v1\/webcast\/([^/]+)$/))) {
      const c = conf(decodeURIComponent(m[1])); if (!c) return fail(res, 404, 'Conference not found');
      if (M === 'GET') return ok(res, { webcast: c.webcastConfig || {} });
      if (M === 'PATCH') { c.webcastConfig = { ...(c.webcastConfig || {}), ...(body || {}) }; return ok(res, { webcast: c.webcastConfig }); }
    }

    // Webcast Participation Requests v2
    if (M === 'GET' && (m = path.match(/^\/api\/v2\/webcast\/([^/]+)\/participation$/))) {
      const c = conf(decodeURIComponent(m[1])); if (!c) return fail(res, 404, 'Conference not found');
      return json(res, 200, { requests: c.webcastRequests || [] });
    }
    if (M === 'POST' && (m = path.match(/^\/api\/v2\/webcast\/([^/]+)\/participation\/([^/]+)\/accept$/))) {
      const c = conf(decodeURIComponent(m[1])); if (!c) return fail(res, 404, 'Conference not found');
      const acc = decodeURIComponent(m[2]);
      c.webcastRequests = (c.webcastRequests || []).filter((r) => r.account !== acc);
      if (!c.participants.some((p) => p.id === acc)) c.participants.push(part(acc, { displayName: acc, isOnline: true }));
      return json(res, 200, { ok: true, accepted: acc });
    }
    if (M === 'POST' && (m = path.match(/^\/api\/v2\/webcast\/([^/]+)\/move\/([^/]+)$/))) {
      const c = conf(decodeURIComponent(m[1])); if (!c) return fail(res, 404, 'Conference not found');
      const acc = decodeURIComponent(m[2]);
      c.webcastRequests = (c.webcastRequests || []).filter((r) => r.account !== acc);
      if (!c.participants.some((p) => p.id === acc)) c.participants.push(part(acc, { displayName: acc, isOnline: true }));
      return json(res, 200, { ok: true, moved: acc });
    }

    // Moderator v2 & Chat v1
    if ((m = path.match(/^\/api\/v2\/conferences\/([^/]+)\/moderator$/))) {
      const c = conf(decodeURIComponent(m[1])); if (!c) return fail(res, 404, 'Conference not found');
      if (M === 'GET') return json(res, 200, c.moderatorConfig || { conference: c.number, moderator: null, moderators: [] });
      if (M === 'PATCH') {
        c.moderatorConfig = { ...(c.moderatorConfig || {}), ...(body || {}) };
        if (body && ('moderators' in body || 'moderator' in body)) {
          const modSet = new Set([
            ...(Array.isArray(c.moderatorConfig.moderators) ? c.moderatorConfig.moderators.map(String) : []),
            ...(c.moderatorConfig.moderator ? [String(c.moderatorConfig.moderator)] : []),
          ]);
          c.participants.forEach((p) => { p.isModerator = modSet.has(String(p.id)); });
        }
        return json(res, 200, c.moderatorConfig);
      }
    }
    if ((m = path.match(/^\/api\/v1\/messages\/([^/]+)$/))) {
      const c = conf(decodeURIComponent(m[1])); if (!c) return fail(res, 404, 'Conference not found');
      if (M === 'GET') return ok(res, { messages: c.chatMessages || [] });
      if (M === 'POST') {
        const msg = { id: `msg_${Date.now()}`, sender: body?.sender || 'Operator', senderName: body?.sender || 'Operator', message: String(body?.message || body?.text || ''), createdAt: new Date().toISOString() };
        c.chatMessages = [...(c.chatMessages || []), msg];
        return ok(res, { message: msg }, 201);
      }
    }
    if (M === 'DELETE' && (m = path.match(/^\/api\/v1\/messages\/([^/]+)\/([^/]+)$/))) {
      const c = conf(decodeURIComponent(m[1])); if (!c) return fail(res, 404, 'Conference not found');
      const mid = decodeURIComponent(m[2]);
      c.chatMessages = (c.chatMessages || []).filter((x) => String(x.id) !== mid);
      return ok(res, {});
    }

    // Participants & Layouts
    if (M === 'GET' && (m = path.match(/^\/api\/v1\/participants\/([^/]+)$/))) {
      const c = conf(decodeURIComponent(m[1])); if (!c) return fail(res, 404, 'Conference not found');
      const all = c.active ? c.participants : c.participants.map((p) => ({ ...p, isOnline: false }));
      const offset = Math.max(0, Number(url.searchParams.get('offset')) || 0);
      const limitParam = Number(url.searchParams.get('limit'));
      const page = Number.isFinite(limitParam) && limitParam > 0 ? all.slice(offset, offset + limitParam) : all.slice(offset);
      return ok(res, { total: all.length, participants: page, maxParticipants: 0, totalOnline: all.filter((p) => p.isOnline).length }, 200, { 'X-Total-Count': String(all.length) });
    }
    if ((m = path.match(/^\/api\/v1\/layout\/([^/]+)\/([^/]+)$/))) {
      const c = conf(decodeURIComponent(m[1])); if (!c) return fail(res, 404, 'Conference not found');
      const p = c.participants.find((x) => x.id === decodeURIComponent(m[2])); if (!p) return fail(res, 404, 'Participant not found');
      if (M === 'GET') return ok(res, { layout: p.personalLayout || { mosaic: 'auto', positions: Array(150).fill('auto'), dontShowYourself: false } });
      if (M === 'POST') {
        const positions = Array(150).fill('auto');
        if (Array.isArray(body?.positions)) body.positions.forEach((v, i) => { positions[i] = v; });
        p.personalLayout = { mosaic: String(body?.mosaic || 'auto'), positions, positionsCanBecomeLecturer: body?.positionsCanBecomeLecturer || Array(150).fill(1), dontShowYourself: Boolean(body?.dontShowYourself) };
        return ok(res, { layout: p.personalLayout }, 201);
      }
    }
    if ((m = path.match(/^\/api\/v1\/layout\/([^/]+)$/))) {
      const c = conf(decodeURIComponent(m[1])); if (!c) return fail(res, 404, 'Conference not found');
      if (M === 'GET') return ok(res, { layout: c.layout });
      if (M === 'POST') {
        if (!body?.mosaic || !Array.isArray(body.positions)) return json(res, 422, { status: 'fail', data: { positions: 'required' } });
        const positions = Array(150).fill('auto'); body.positions.forEach((p, i) => { positions[i] = p; });
        c.layout = { ...c.layout, mosaic: String(body.mosaic), positions, positionsCanBecomeLecturer: body.positionsCanBecomeLecturer ?? c.layout.positionsCanBecomeLecturer };
        c.settings.mosaic = String(body.mosaic);
        return ok(res, {}, 201);
      }
    }
    if ((m = path.match(/^\/api\/v1\/participant\/([^/]+)\/([^/]+)\/settings$/))) {
      const c = conf(decodeURIComponent(m[1])); if (!c) return fail(res, 404, 'Conference not found');
      const p = c.participants.find((x) => x.id === decodeURIComponent(m[2])); if (!p) return fail(res, 404, 'not found');
      if (M === 'GET') return ok(res, { settings: { ...(p.settings || {}), watermark: p.watermark } });
      if (M === 'PATCH') { p.settings = { ...(p.settings || {}), ...(body || {}) }; return ok(res, { settings: p.settings }); }
    }
    if (M === 'PATCH' && (m = path.match(/^\/api\/v1\/watermark\/([^/]+)\/([^/]+)$/))) {
      const c = conf(decodeURIComponent(m[1])); if (!c) return fail(res, 404, 'Conference not found');
      const p = c.participants.find((x) => x.id === decodeURIComponent(m[2])); if (!p) return fail(res, 404, 'not found');
      p.watermark = String(body?.watermark ?? '');
      p.displayName = p.watermark || p.id;
      return ok(res, { watermark: p.watermark });
    }
    if (M === 'POST' && (m = path.match(/^\/api\/v2\/conferences\/([^/]+)\/participants\/([^/]+)\/status-bar$/))) {
      const c = conf(decodeURIComponent(m[1])); if (!c) return fail(res, 404, 'Conference not found');
      return json(res, 200, { ok: true, conference: c.number, participant: decodeURIComponent(m[2]) });
    }
    if (M === 'DELETE' && (m = path.match(/^\/api\/v2\/conferences\/([^/]+)\/connections\/([^/]+)\/presentation$/))) {
      const c = conf(decodeURIComponent(m[1])); if (!c) return fail(res, 404, 'Conference not found');
      const p = c.participants.find((x) => x.id === decodeURIComponent(m[2]));
      if (p?.params) { p.params.txH239Resolution = null; p.params.txH239Bitrate = 0; }
      return json(res, 200, { ok: true });
    }
    if (M === 'GET' && (m = path.match(/^\/api\/v1\/participant\/([^/]+)\/([^/]+)$/))) {
      const p = conf(decodeURIComponent(m[1]))?.participants.find((x) => x.id === decodeURIComponent(m[2])); return p ? ok(res, { participant: p }) : fail(res, 404, 'not found');
    }
    if (M === 'DELETE' && (m = path.match(/^\/api\/v1\/participant\/([^/]+)\/(.+)$/))) {
      const c = conf(decodeURIComponent(m[1])); if (!c) return fail(res, 404, 'Conference not found');
      const pid = decodeURIComponent(m[2]);
      c.participants = c.participants.filter((p) => p.id !== pid);
      c.layout.positions = c.layout.positions.map((x) => (x === pid ? 'auto' : x));
      return ok(res, {});
    }

    // Accounts v1 CRUD + Account Groups v2 + Address Book v2
    if (path === '/api/v1/accounts') {
      if (M === 'GET') {
        const q = String(url.searchParams.get('search') || '').trim().toLowerCase();
        const rows = S.data.accounts
          .filter((a) => !q || `${a.number} ${a.description || ''}`.toLowerCase().includes(q))
          .map((a) => ({ ...a, addressBookContact: null, VoIPSecret: 'secret', email: a.email || '', source: a.ldapInfo ? 'ldap' : 'local', groups: a.groups || [], settings: { bandwidth: a.bandwidth || 2048 }, status: null }));
        const offset = Math.max(0, Number(url.searchParams.get('offset')) || 0);
        const limitParam = Number(url.searchParams.get('limit'));
        const page = Number.isFinite(limitParam) && limitParam > 0 ? rows.slice(offset, offset + limitParam) : rows.slice(offset);
        return ok(res, { accounts: page, total: rows.length }, 200, { 'X-Total-Count': String(rows.length) });
      }
      if (M === 'POST') {
        const acc = { number: String(body.number), description: String(body.description || body.name || body.number), type: body.type || 'SIP', email: body.email || '', ldapInfo: '', bandwidth: Number(body.bandwidth) || 2048, groups: [] };
        S.data.accounts = S.data.accounts.filter((a) => a.number !== acc.number);
        S.data.accounts.push(acc);
        return ok(res, { account: acc }, 201);
      }
    }
    if (M === 'PATCH' && (m = path.match(/^\/api\/v1\/account\/([^/]+)$/))) {
      const acc = S.data.accounts.find((a) => String(a.number) === decodeURIComponent(m[1]));
      if (!acc) return fail(res, 404, 'Account not found');
      if (body?.description != null) acc.description = String(body.description);
      if (body?.type != null) acc.type = String(body.type);
      if (body?.email != null) acc.email = String(body.email);
      if (body?.bandwidth != null) acc.bandwidth = Number(body.bandwidth);
      return ok(res, { account: acc });
    }
    if (M === 'POST' && path === '/api/v1/delete_accounts') {
      const nums = new Set((body?.accounts || []).map(String));
      S.data.accounts = S.data.accounts.filter((a) => !nums.has(String(a.number)));
      return ok(res, { deleted: nums.size });
    }
    if (path === '/api/v2/accounts/groups') {
      if (M === 'GET') return json(res, 200, { groups: S.data.accountGroups || [] });
      if (M === 'POST') {
        const g = { id: `ag_${Date.now()}`, name: String(body?.name || ''), description: String(body?.description || ''), accounts: Array.isArray(body?.accounts) ? body.accounts.map(String) : [] };
        S.data.accountGroups = [...(S.data.accountGroups || []), g];
        return json(res, 201, g);
      }
    }
    if ((m = path.match(/^\/api\/v2\/accounts\/groups\/([^/]+)$/))) {
      const id = decodeURIComponent(m[1]);
      if (M === 'PATCH') {
        const g = (S.data.accountGroups || []).find((x) => String(x.id) === id);
        if (!g) return fail(res, 404, 'Group not found');
        Object.assign(g, body || {});
        return json(res, 200, g);
      }
      if (M === 'DELETE') {
        S.data.accountGroups = (S.data.accountGroups || []).filter((x) => String(x.id) !== id);
        return json(res, 200, { ok: true });
      }
    }
    if (path === '/api/v2/addressBook') {
      if (M === 'GET') return json(res, 200, { contacts: S.data.addressBook || [] });
      if (M === 'POST') {
        const c = { id: `ab_${Date.now()}`, name: String(body?.name || ''), number: String(body?.number || ''), protocol: body?.protocol || 'SIP', description: String(body?.description || '') };
        S.data.addressBook = [...(S.data.addressBook || []), c];
        return json(res, 201, c);
      }
    }
    if ((m = path.match(/^\/api\/v2\/addressBook\/([^/]+)$/))) {
      const id = decodeURIComponent(m[1]);
      if (M === 'PATCH') {
        const c = (S.data.addressBook || []).find((x) => String(x.id) === id);
        if (!c) return fail(res, 404, 'Contact not found');
        Object.assign(c, body || {});
        return json(res, 200, c);
      }
      if (M === 'DELETE') {
        S.data.addressBook = (S.data.addressBook || []).filter((x) => String(x.id) !== id);
        return json(res, 200, { ok: true });
      }
    }

    // Gateways v1
    if (path === '/api/v1/gateways') {
      if (M === 'GET') return ok(res, { gateways: S.data.gateways || [] });
      if (M === 'POST') {
        const gw = { id: `gw_${Date.now()}`, activeCalls: 0, maxCalls: 60, enabled: true, status: 'active', ...(body || {}) };
        S.data.gateways = [...(S.data.gateways || []), gw];
        return ok(res, { gateway: gw }, 201);
      }
    }
    if ((m = path.match(/^\/api\/v1\/gateway\/([^/]+)$/))) {
      const id = decodeURIComponent(m[1]);
      if (M === 'PATCH') {
        const gw = (S.data.gateways || []).find((x) => String(x.id) === id);
        if (!gw) return fail(res, 404, 'Gateway not found');
        Object.assign(gw, body || {});
        if (body?.enabled !== undefined) gw.status = body.enabled ? 'active' : 'inactive';
        return ok(res, { gateway: gw });
      }
      if (M === 'DELETE') {
        S.data.gateways = (S.data.gateways || []).filter((x) => String(x.id) !== id);
        return ok(res, {});
      }
    }

    // MCU Schedules v1
    if (path === '/api/v1/schedules') {
      if (M === 'GET') return ok(res, { schedules: S.data.schedules || [] });
      if (M === 'POST') {
        const sch = { id: `sch_mcu_${Date.now()}`, enabled: true, temporary: false, ...(body || {}) };
        S.data.schedules = [...(S.data.schedules || []), sch];
        return ok(res, { schedule: sch }, 201);
      }
    }
    if (M === 'PUT' && (m = path.match(/^\/api\/v1\/schedules\/([^/]+)\/([^/]+)$/))) {
      const sid = decodeURIComponent(m[2]);
      const sch = (S.data.schedules || []).find((x) => String(x.id) === sid);
      if (!sch) return fail(res, 404, 'Schedule not found');
      Object.assign(sch, body || {}, { conference: decodeURIComponent(m[1]) });
      return ok(res, { schedule: sch });
    }
    if (M === 'POST' && path === '/api/v1/delete_schedules') {
      const ids = new Set((body?.schedules || []).map(String));
      S.data.schedules = (S.data.schedules || []).filter((x) => !ids.has(String(x.id)));
      return ok(res, { deleted: ids.size });
    }
    if (M === 'POST' && path === '/api/v1/schedule_temporary_conference') {
      const num = String(body?.conference || 8000 + (S.data.schedules?.length || 0));
      const sch = { id: `sch_tmp_${Date.now()}`, conference: num, description: body?.description || 'Phòng tạm thời', startTime: body?.startTime, endTime: body?.endTime, temporary: true, enabled: true, mosaic: body?.mosaic || '4' };
      S.data.schedules = [...(S.data.schedules || []), sch];
      return ok(res, { schedule: sch }, 201);
    }

    // Recordings v1/v2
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
    if (M === 'POST' && path === '/api/v2/recordings/bulkDelete') {
      const ids = new Set((body?.ids || []).map(String));
      S.data.recordings = S.data.recordings.filter((r) => !ids.has(String(r.id)));
      return json(res, 200, { ok: true, deleted: ids.size });
    }
    if (M === 'GET' && (m = path.match(/^\/api\/v2\/recordings\/downloadSource\/(.+)$/))) {
      const recId = decodeURIComponent(m[1]);
      const rec = S.data.recordings.find((r) => String(r.id) === recId);
      if (!rec) return fail(res, 404, 'Recording not found');
      const payload = Buffer.from(`VINTEO-SIM-RECORDING:${rec.id}`);
      res.writeHead(200, { 'Content-Type': 'video/mp4', 'Content-Length': String(payload.length) });
      return res.end(payload);
    }
    if (M === 'GET' && (m = path.match(/^\/api\/v2\/recordings\/([^/]+)\/thumbnail$/))) {
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="90"><rect width="160" height="90" fill="#1e293b"/><text x="80" y="50" text-anchor="middle" fill="#94a3b8" font-family="sans-serif" font-size="11">${m[1]}</text></svg>`;
      res.writeHead(200, { 'Content-Type': 'image/svg+xml; charset=utf-8' });
      return res.end(svg);
    }
    if ((m = path.match(/^\/api\/v2\/recordings\/([^/]+)\/conversions$/))) {
      const rid = decodeURIComponent(m[1]);
      S.data.recordingConversions = S.data.recordingConversions || {};
      if (M === 'GET') return json(res, 200, { conversions: S.data.recordingConversions[rid] || [] });
      if (M === 'POST') {
        const item = { id: `conv_${Date.now()}`, recordingId: rid, format: body?.format || 'mp4', resolution: body?.resolution || '1280x720', status: 'completed', progress: 100, createdAt: new Date().toISOString() };
        S.data.recordingConversions[rid] = [...(S.data.recordingConversions[rid] || []), item];
        return json(res, 201, item);
      }
    }
    if (M === 'GET' && (m = path.match(/^\/api\/v2\/recordings\/([^/]+)\/protocols$/))) {
      const rid = decodeURIComponent(m[1]);
      return json(res, 200, { protocols: (S.data.recordingProtocols || {})[rid] || [] });
    }
    if (M === 'GET' && (m = path.match(/^\/api\/v2\/recordings\/([^/]+)\/protocols\/([^/]+)\/download$/))) {
      const txt = Buffer.from(`Vinteo Conference Protocol\nRecording: ${m[1]}\nProtocol: ${m[2]}\nStatus: OK\n`, 'utf8');
      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Content-Length': String(txt.length) });
      return res.end(txt);
    }

    // CDR v2 + BYE Packets + Reports
    if (M === 'GET' && path === '/api/v2/cdr/records') {
      const q = String(url.searchParams.get('search') || '').trim().toLowerCase();
      const filtered = q
        ? S.data.cdr.filter((r) => `${r.conference} ${r.number} ${r.name} ${r.protocol} ${r.disconnectCause || ''}`.toLowerCase().includes(q))
        : S.data.cdr;
      const offset = Math.max(0, Number(url.searchParams.get('offset')) || 0);
      const limit = Math.max(1, Number(url.searchParams.get('limit')) || 50);
      return json(res, 200, { records: filtered.slice(offset, offset + limit), total: filtered.length });
    }
    if (M === 'GET' && (m = path.match(/^\/api\/v2\/cdr\/bye-packets\/([^/]+)$/))) {
      const cid = decodeURIComponent(m[1]);
      return json(res, 200, {
        id: cid,
        packet: `BYE sip:1000@mcu.vinteo.local SIP/2.0\r\nVia: SIP/2.0/UDP 10.10.1.50:5060;branch=z9hG4bK-${cid}\r\nFrom: <sip:201@corp.local>;tag=sim991\r\nTo: <sip:1000@mcu.vinteo.local>;tag=mcu100\r\nCall-ID: ${cid}@vinteo.local\r\nCSeq: 2 BYE\r\nReason: Q.850;cause=16;text="Normal Clearing"\r\nContent-Length: 0\r\n`,
      });
    }
    if (path === '/api/v2/cdr/reports') {
      if (M === 'GET') return json(res, 200, { reports: S.data.cdrReports || [] });
      if (M === 'POST') {
        const rep = { id: `rep_${Date.now()}`, name: body?.name || `CDR Report ${body?.from || ''}..${body?.to || ''}`, format: body?.format || 'csv', from: body?.from, to: body?.to, status: 'ready', createdAt: new Date().toISOString(), size: 8192 };
        S.data.cdrReports = [rep, ...(S.data.cdrReports || [])];
        return json(res, 201, rep);
      }
    }
    if (M === 'GET' && (m = path.match(/^\/api\/v2\/cdr\/reports\/([^/]+)\/download$/))) {
      const csv = Buffer.from('id,conference,caller,protocol,duration,disconnectCause\ncdr_1,1000,102,SIP,3600,Normal Clearing\n', 'utf8');
      res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Length': String(csv.length) });
      return res.end(csv);
    }
    if (M === 'DELETE' && (m = path.match(/^\/api\/v2\/cdr\/reports\/([^/]+)$/))) {
      const rid = decodeURIComponent(m[1]);
      S.data.cdrReports = (S.data.cdrReports || []).filter((x) => String(x.id) !== rid);
      return json(res, 200, { ok: true });
    }

    // Purgatory & Spectators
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

    // Licenses
    if (M === 'GET' && path === '/api/v2/system/licenses') {
      const activeParts = Object.values(S.data.conferences).flatMap((c) => (c.active ? c.participants.filter((p) => p.isOnline) : []));
      let fullHdUsed = 0; let hdUsed = 0; let webRtcUsed = 0;
      for (const p of activeParts) {
        if (String(p.type).toUpperCase() === 'WEBRTC') webRtcUsed++;
        else if (String(p.params?.rxResolution || '').startsWith('1920')) fullHdUsed++;
        else hdUsed++;
      }
      const roundCap = (used, minCap) => Math.max(minCap, Math.ceil((used * 1.35) / 25) * 25);
      return json(res, 200, {
        type: 'static',
        fullHd: { used: fullHdUsed, total: roundCap(fullHdUsed, 20) },
        hd: { used: hdUsed, total: roundCap(hdUsed, 40) },
        sd: { used: 0, total: 60 },
        webRtc720: { used: webRtcUsed, total: roundCap(webRtcUsed, 30) },
        spectator: { used: 0, total: 100 },
      });
    }

    // Webhooks v2
    if (M === 'GET' && path === '/api/v2/webhooks/daemon') {
      return json(res, 200, { running: true, status: 'active', queueSize: 0, activeSubscribers: (S.data.webhooks || []).filter((w) => w.enabled).length, uptimeSec: 86400 });
    }
    if (M === 'GET' && path === '/api/v2/webhooks/events/types') {
      return json(res, 200, ['*', 'conference.started', 'conference.stopped', 'participant.connected', 'participant.disconnected', 'recording.started', 'recording.stopped']);
    }
    if (M === 'GET' && path === '/api/v2/webhooks/events') {
      return json(res, 200, { events: S.data.webhookEvents || [] });
    }
    if (path === '/api/v2/webhooks/subscribers') {
      if (M === 'GET') return json(res, 200, { subscribers: S.data.webhooks || [] });
      if (M === 'POST') {
        const wh = { id: `wh_${Date.now()}`, enabled: true, lastStatus: null, lastTriggeredAt: null, ...(body || {}) };
        S.data.webhooks = [...(S.data.webhooks || []), wh];
        return json(res, 201, wh);
      }
    }
    if (M === 'POST' && (m = path.match(/^\/api\/v2\/webhooks\/subscribers\/([^/]+)\/(enable|disable|ping)$/))) {
      const id = decodeURIComponent(m[1]);
      const op = m[2];
      const wh = (S.data.webhooks || []).find((x) => String(x.id) === id);
      if (!wh) return fail(res, 404, 'Webhook not found');
      if (op === 'enable') wh.enabled = true;
      if (op === 'disable') wh.enabled = false;
      if (op === 'ping') {
        wh.lastStatus = 200;
        wh.lastTriggeredAt = Date.now();
        S.data.webhookEvents = [{ id: `we_${Date.now()}`, subscriberId: wh.id, type: 'webhook.ping', url: wh.url, status: 200, delivered: true, createdAt: new Date().toISOString(), error: null }, ...(S.data.webhookEvents || [])];
        return json(res, 200, { ok: true, status: 200, latencyMs: 14 });
      }
      return json(res, 200, wh);
    }
    if ((m = path.match(/^\/api\/v2\/webhooks\/subscribers\/([^/]+)$/))) {
      const id = decodeURIComponent(m[1]);
      if (M === 'PATCH') {
        const wh = (S.data.webhooks || []).find((x) => String(x.id) === id);
        if (!wh) return fail(res, 404, 'Webhook not found');
        Object.assign(wh, body || {});
        return json(res, 200, wh);
      }
      if (M === 'DELETE') {
        S.data.webhooks = (S.data.webhooks || []).filter((x) => String(x.id) !== id);
        return json(res, 200, { ok: true });
      }
    }

    // MCU Users & API Keys v2
    if (path === '/api/v2/users') {
      if (M === 'GET') return json(res, 200, { users: S.data.mcuUsers || [] });
      if (M === 'POST') {
        const u = { id: `u_mcu_${Date.now()}`, username: String(body?.username || ''), name: String(body?.name || body?.username || ''), email: String(body?.email || ''), role: body?.role || 'operator', enabled: body?.enabled !== false, createdAt: new Date().toISOString() };
        S.data.mcuUsers = [...(S.data.mcuUsers || []), u];
        return json(res, 201, u);
      }
    }
    if ((m = path.match(/^\/api\/v2\/users\/([^/]+)$/))) {
      const id = decodeURIComponent(m[1]);
      if (M === 'PATCH') {
        const u = (S.data.mcuUsers || []).find((x) => String(x.id) === id);
        if (!u) return fail(res, 404, 'User not found');
        Object.assign(u, body || {});
        return json(res, 200, u);
      }
      if (M === 'DELETE') {
        S.data.mcuUsers = (S.data.mcuUsers || []).filter((x) => String(x.id) !== id);
        return json(res, 200, { ok: true });
      }
    }
    if (path === '/api/v2/apiKeys') {
      if (M === 'GET') return json(res, 200, { apiKeys: S.data.mcuApiKeys || [] });
      if (M === 'POST') {
        const token = `v2k_${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`;
        const key = { id: `ak_mcu_${Date.now()}`, name: String(body?.name || ''), description: String(body?.description || ''), prefix: `${token.slice(0, 12)}...`, scopes: Array.isArray(body?.scopes) ? body.scopes : ['conferences:write'], enabled: true, expiresAt: body?.expiresAt ?? null, createdAt: new Date().toISOString() };
        S.data.mcuApiKeys = [...(S.data.mcuApiKeys || []), key];
        return json(res, 201, { ...key, token });
      }
    }
    if ((m = path.match(/^\/api\/v2\/apiKeys\/([^/]+)$/))) {
      const id = decodeURIComponent(m[1]);
      if (M === 'PATCH') {
        const k = (S.data.mcuApiKeys || []).find((x) => String(x.id) === id);
        if (!k) return fail(res, 404, 'API key not found');
        Object.assign(k, body || {});
        return json(res, 200, k);
      }
      if (M === 'DELETE') {
        S.data.mcuApiKeys = (S.data.mcuApiKeys || []).filter((x) => String(x.id) !== id);
        return json(res, 200, { ok: true });
      }
    }

    // Conference & Participant v1 POST actions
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
        case 'disable_mic':
          if (body?.notLecturer === true) {
            c.participants.forEach((p) => { if (p.isOnline && !p.isLecturer && !p.isModerator) p.params.mic = false; });
          } else {
            setParams(c, ids, 'mic', false);
          }
          break;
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
        case 'participants/show': c.participants.forEach((p) => { if (ids.includes(p.id)) p.hidden = false; }); break;
        case 'participants/hide': c.participants.forEach((p) => { if (ids.includes(p.id)) p.hidden = true; }); break;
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
        case 'dismiss_request_word': c.participants.forEach((p) => { if (ids.includes(p.id) || p.id === String(body.participant)) p.requestWord = false; }); break;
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
