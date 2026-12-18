import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { mkdtemp, rm } from 'node:fs/promises';
import { startMockVinteo } from './mockVinteo.js';
import { createApp } from '../dist/server/src/app.js';

let mock; let app; let base; let tmpDir;

const api = async (method, path, body, headers = {}) => {
  const r = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...headers }, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text();
  let json = null; try { json = text ? JSON.parse(text) : null; } catch { json = text; }
  return { status: r.status, body: json };
};

/** Opens an SSE stream and resolves with the first event of `type` that passes `pred`. */
function waitEvent(path, type, pred = () => true, timeoutMs = 4000) {
  return new Promise((resolve, reject) => {
    const req = http.get(base + path, (res) => {
      let buf = '';
      res.on('data', (c) => {
        buf += c;
        let i;
        while ((i = buf.indexOf('\n\n')) >= 0) {
          const frame = buf.slice(0, i); buf = buf.slice(i + 2);
          const ev = /^event: (.+)$/m.exec(frame)?.[1]; const data = /^data: (.+)$/m.exec(frame)?.[1];
          if (ev === type) { const d = JSON.parse(data); if (pred(d)) { clearTimeout(t); req.destroy(); resolve(d); return; } }
        }
      });
    });
    const t = setTimeout(() => { req.destroy(); reject(new Error(`no ${type} event`)); }, timeoutMs);
  });
}

before(async () => {
  tmpDir = await mkdtemp(path.join(os.tmpdir(), 'vinteo-ops-test-'));
  mock = await startMockVinteo();
  app = await createApp({
    dataDir: tmpDir,
    auth: { enabled: false },
    mcus: [{ id: 'hn1', name: 'Vinteo HN-01', baseUrl: mock.baseUrl, username: 'admin', password: 'pw', webhookToken: 'hooktok', monitor: { displayName: 'Giám sát 01' } }],
    polling: { conferencesMs: 60_000, participantsMs: 60_000 },
    store: { type: 'memory' },
  }, { logger: { warn() {}, error() {} } });
  const addr = await app.start(0, '127.0.0.1');
  base = `http://127.0.0.1:${addr.port}`;
});
after(async () => {
  await app.stop();
  await mock.close();
  if (tmpDir) await rm(tmpDir, { recursive: true, force: true });
});

test('MCU list reports status and version', async () => {
  const { body } = await api('GET', '/api/mcus');
  assert.equal(body[0].id, 'hn1');
  assert.equal(body[0].status.ok, true);
  assert.equal(body[0].status.version, '2.42.4');
  assert.equal(body[0].capabilities.cellAssignment, true);
});

test('conference list uses the server list shape (counts)', async () => {
  const { body } = await api('GET', '/api/mcus/hn1/conferences');
  const c = body.find((x) => x.id === '1000');
  assert.equal(c.active, true);
  assert.equal(c.participantsTotal, 4);
  assert.equal(c.participantsOnline, 4);
  assert.equal(body.find((x) => x.id === '1001').active, false);
});

test('conference detail: participants mapped, layout trimmed to the mosaic panel count', async () => {
  const { body } = await api('GET', '/api/mcus/hn1/conferences/1000');
  const byId = Object.fromEntries(body.participants.map((p) => [p.id, p]));
  assert.equal(byId['103'].media.mic, false);
  assert.equal(byId['201'].requestingFloor, true);
  assert.equal(byId['102'].isLecturer, true);
  assert.equal(body.layout.mosaic, '4');
  assert.deepEqual(body.layout.cells, ['102', '101', null, null, null, null, null, null]);   // code 4 = 1+7 -> 8 panels
});

test('participant actions reach the MCU and land in the audit log', async () => {
  const r = await api('POST', '/api/mcus/hn1/conferences/1000/participants/action', { action: 'mic', ids: ['101'], on: false });
  assert.equal(r.status, 200);
  assert.equal(mock.state.data.conferences[1000].participants.find((p) => p.id === '101').params.mic, false);
  const audit = (await api('GET', '/api/audit')).body;
  assert.equal(audit[0].action, 'participant.mic');
  assert.equal(audit[0].ok, true);
  assert.equal((await api('POST', '/api/mcus/hn1/conferences/1000/participants/action', { action: 'explode', ids: ['101'] })).status, 400);
  assert.equal((await api('POST', '/api/mcus/hn1/conferences/1000/participants/action', { action: 'mic', ids: [] })).status, 400);
});

test('drag a directory account into a cell: added, called, pinned with "auto" elsewhere', async () => {
  const r = await api('POST', '/api/mcus/hn1/conferences/1000/layout/place', { cell: 2, source: { kind: 'account', number: '512' } });
  assert.equal(r.status, 200);
  assert.equal(r.body.dialed, true);
  const c = mock.state.data.conferences[1000];
  assert.equal(c.layout.positions.length, 150);
  assert.deepEqual(c.layout.positions.slice(0, 4), ['102', '101', '512', 'auto']);
  assert.equal(c.participants.find((p) => p.id === '512').isOnline, true);
  assert.equal(mock.lastCall('/api/v1/layout/1000').body.positionsCanBecomeLecturer.length, 150);
});

test('swap two cells and clear one', async () => {
  await api('POST', '/api/mcus/hn1/conferences/1000/layout/swap', { a: 0, b: 2 });
  assert.deepEqual(mock.state.data.conferences[1000].layout.positions.slice(0, 3), ['512', '101', '102']);
  await api('POST', '/api/mcus/hn1/conferences/1000/layout/clear', { cell: 1 });
  assert.equal(mock.state.data.conferences[1000].layout.positions[1], 'auto');
});

test('mosaic change keeps pinned cells that still fit; unknown code is refused', async () => {
  const r = await api('PUT', '/api/mcus/hn1/conferences/1000/mosaic', { mosaic: '27' });
  assert.equal(r.status, 200);
  const c = mock.state.data.conferences[1000];
  assert.equal(c.layout.mosaic, '27');
  assert.equal(c.layout.positions[0], '512');
  assert.equal((await api('PUT', '/api/mcus/hn1/conferences/1000/mosaic', { mosaic: '999' })).status, 400);
  const d = (await api('GET', '/api/mcus/hn1/conferences/1000')).body;
  assert.equal(d.layout.cells.length, 12);   // mosaic 27 = 1+11
});

test('external address: fast call then pin', async () => {
  const r = await api('POST', '/api/mcus/hn1/conferences/1000/layout/place', { cell: 3, source: { kind: 'address', address: '10.1.2.3', protocol: 'H.323' } });
  assert.equal(r.status, 200);
  assert.deepEqual(mock.lastCall('/api/v1/fast_call').body, { conference: '1000', number: '10.1.2.3', type: 'H323' });
  assert.equal(mock.state.data.conferences[1000].layout.positions[3], '10.1.2.3');
});

test('MCU errors come back as readable 422/502 and are audited as failures', async () => {
  const r = await api('POST', '/api/mcus/hn1/conferences/1001/dial', { address: '10.9.9.9' });   // 1001 not active
  assert.equal(r.status, 422);
  assert.match(r.body.error, /not active/);
  const audit = (await api('GET', '/api/audit?limit=1')).body[0];
  assert.equal(audit.ok, false);
  assert.equal((await api('GET', '/api/mcus/nope/conferences')).status, 404);
});

test('move participants between conferences on the same MCU', async () => {
  await api('POST', '/api/mcus/hn1/conferences/1001/start');
  const r = await api('POST', '/api/mcus/hn1/conferences/1001/move', { from: '1000', ids: ['201'] });
  assert.equal(r.status, 200);
  assert.ok(mock.state.data.conferences[1001].participants.some((p) => p.id === '201'));
  assert.ok(!mock.state.data.conferences[1000].participants.some((p) => p.id === '201'));
});

test('monitor URL: web client, auto-join, locked, base64 PIN', async () => {
  const { body } = await api('GET', '/api/mcus/hn1/conferences/1000/monitor');
  const u = new URL(body.url);
  assert.equal(u.pathname, '/client');
  assert.equal(u.searchParams.get('conference'), '1000');
  assert.equal(u.searchParams.get('displayName'), 'Giám sát 01');
  assert.equal(u.searchParams.get('call'), 'true');
  assert.equal(u.searchParams.get('pin'), Buffer.from('123456').toString('base64'));
  assert.match(u.searchParams.get('nocontrols'), /videocam/);
});

test('directory never exposes account secrets', async () => {
  const { body } = await api('GET', '/api/mcus/hn1/directory');
  assert.ok(body.length >= 8);
  assert.ok(body.every((a) => !('VoIPSecret' in a) && !('settings' in a)));
});

test('groups: org tree from LDAP OUs, manual subgroup, move guard, invite a whole branch', async () => {
  const sync = (await api('POST', '/api/groups/sync-org')).body;
  assert.ok(sync.groups >= 8);
  const root = sync.tree.find((g) => g.name === 'Tổng công ty');
  const tech = root.children.find((g) => g.name === 'Khối Công nghệ');
  const dev = tech.children.find((g) => g.name === 'Nhóm Lập trình');
  assert.deepEqual(dev.children.map((g) => g.name).sort(), ['Nhóm BA', 'Nhóm Thiết kế']);

  const qa = (await api('POST', '/api/groups', { name: 'Nhóm Kiểm thử', parentId: dev.id })).body;
  assert.equal(qa.parentId, dev.id);
  await api('POST', `/api/groups/${qa.id}/members`, { members: [{ mcu: 'hn1', number: '103' }] });
  assert.equal((await api('PATCH', `/api/groups/${dev.id}`, { parentId: qa.id })).status, 400);  // cycle

  // re-sync keeps the manual group
  const again = (await api('POST', '/api/groups/sync-org')).body.tree;
  const flat = (ns) => ns.flatMap((n) => [n, ...flat(n.children)]);
  assert.ok(flat(again).some((g) => g.id === qa.id && g.members.length === 1));

  const inv = await api('POST', `/api/groups/${tech.id}/invite`, { mcu: 'hn1', conf: '1001' });
  assert.equal(inv.status, 200);
  assert.ok(inv.body.called.includes('514'));
  assert.ok(mock.state.data.conferences[1001].participants.some((p) => p.id === '514' && p.isOnline));

  assert.equal((await api('DELETE', `/api/groups/${qa.id}`)).status, 200);
});

test('SSE pushes initial baseline, compact conferenceDelta on small edits, and full snapshot on >40% edits', async () => {
  await api('GET', '/api/mcus/hn1/conferences/1000');
  const baseline = await waitEvent('/api/events?watch=hn1:1000', 'conference', (d) => d.conf === '1000');
  assert.equal(baseline.conference.id, '1000');
  assert.ok(typeof baseline.seq === 'number');

  const gotDelta = waitEvent(
    '/api/events?watch=hn1:1000',
    'conferenceDelta',
    (d) => Array.isArray(d.updated) && d.updated.some((p) => p.id === '102' && !p.media.camera)
  );
  await new Promise((r) => setTimeout(r, 150));
  await api('POST', '/api/mcus/hn1/conferences/1000/participants/action', { action: 'camera', ids: ['102'], on: false });
  const delta = await gotDelta;
  assert.equal(delta.conf, '1000');
  assert.ok(delta.seq > baseline.seq);

  // >40% participant change falls back to full conference snapshot (toggle all online participants' camera on)
  const targetIds = baseline.participants.filter((p) => p.online).map((p) => p.id);
  // Ensure everyone has camera off first, then flip ALL online participants on in one shot (>40% changed)
  await api('POST', '/api/mcus/hn1/conferences/1000/participants/action', { action: 'camera', ids: targetIds, on: false });
  await new Promise((r) => setTimeout(r, 250));
  const gotFull = waitEvent(
    '/api/events?watch=hn1:1000',
    'conference',
    (d) => d.seq > delta.seq && targetIds.every((id) => d.participants.some((p) => p.id === id && p.media.camera))
  );
  await new Promise((r) => setTimeout(r, 150));
  await api('POST', '/api/mcus/hn1/conferences/1000/participants/action', { action: 'camera', ids: targetIds, on: true });
  const full = await gotFull;
  assert.equal(full.conference.id, '1000');
  assert.ok(full.seq > delta.seq);
});

test('webhook: token required, event forwarded to consoles', async () => {
  const bad = await fetch(`${base}/hooks/hn1`, { method: 'POST', headers: { Authorization: 'Bearer nope', 'Content-Type': 'application/json' }, body: '{"type":"x"}' });
  assert.equal(bad.status, 401);
  const got = waitEvent('/api/events', 'mcuEvent', (e) => e.type === 'participant.connected');
  await new Promise((r) => setTimeout(r, 150));
  const okr = await fetch(`${base}/hooks/hn1`, { method: 'POST', headers: { Authorization: 'Bearer hooktok', 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: 9, type: 'participant.connected', timestamp: 1793264269, payload: { conference: { number: '1000' }, participant: { number: '101' } } }) });
  assert.equal(okr.status, 200);
  const e = await got;
  assert.equal(e.conferenceId, '1000');
  assert.equal(e.serverId, 'hn1');
});

test('operator login (HTTP Basic) & RBAC when users are configured', async () => {
  const { verifyPassword } = await import('../dist/server/src/app.js');
  const { scryptSync } = await import('node:crypto');
  const hash = `scrypt$s4lt$${scryptSync('m4tkhau', 's4lt', 32).toString('hex')}`;
  assert.equal(verifyPassword('m4tkhau', hash), true);
  assert.equal(verifyPassword('sai', hash), false);
  const authDir = await mkdtemp(path.join(os.tmpdir(), 'vinteo-ops-auth-'));
  const secured = await createApp({
    dataDir: authDir,
    mcus: [],
    store: { type: 'memory' },
    auth: { enabled: true, users: [{ user: 'op', password: hash, role: 'operator' }] },
  });
  const addr = await secured.start(0, '127.0.0.1');
  const healthUrl = `http://127.0.0.1:${addr.port}/api/health`;
  const mcusUrl = `http://127.0.0.1:${addr.port}/api/mcus`;
  assert.equal((await fetch(healthUrl)).status, 200);
  assert.equal((await fetch(mcusUrl)).status, 401);
  assert.equal((await fetch(mcusUrl, { headers: { Authorization: `Basic ${Buffer.from('op:m4tkhau').toString('base64')}` } })).status, 200);
  await secured.stop();
  await rm(authDir, { recursive: true, force: true });
});

test('malformed URI encoding returns 400 instead of crashing server', async () => {
  const r1 = await fetch(`${base}/api/mcus/%E0%A4%A/conferences`);
  assert.equal(r1.status, 400);
  const r2 = await fetch(`${base}/hooks/%E0%A4%A`, { method: 'POST' });
  assert.equal(r2.status, 400);
  const r3 = await fetch(`${base}/api/health`, { headers: { Cookie: 'vinteo_ops_session=%E0%A4%A' } });
  assert.equal(r3.status, 200);
});

test('simulator parity: lock, media-config, giveFloor clears requestWord, CDR, recordings, purgatory & honest system status', async () => {
  // MCU origin baseUrl exposed safely
  const mcus = (await api('GET', '/api/mcus')).body;
  assert.equal(mcus[0].baseUrl, mock.baseUrl);

  // Lock & unlock conference
  const lockRes = await api('POST', '/api/mcus/hn1/conferences/1000/lock', { locked: true });
  assert.equal(lockRes.status, 200);
  const afterLock = (await api('GET', '/api/mcus/hn1/conferences/1000')).body;
  assert.equal(afterLock.conference.locked, true);
  await api('POST', '/api/mcus/hn1/conferences/1000/lock', { locked: false });

  // Media config round-trip (real Vinteo 2.42.4 fields) + v2 audio channels
  const cfgRes = await api('PUT', '/api/mcus/hn1/conferences/1000/media-config', {
    anonymousBandwidth: 2048,
    anonymousResolution: '1280x720',
    micOff: true,
    displayWatermark: true,
  });
  assert.equal(cfgRes.status, 200);
  const afterCfg = (await api('GET', '/api/mcus/hn1/conferences/1000')).body;
  assert.equal(afterCfg.conference.anonymousBandwidth, 2048);
  assert.equal(afterCfg.conference.micOff, true);

  const audioChPatch = await api('PATCH', '/api/mcus/hn1/conferences/1000/audio-channels', {
    enabled: true,
    channels: [
      { id: 'en', name: 'English', code: 'EN' },
      { id: 'vi', name: 'Tiếng Việt', code: 'VI' },
    ],
  });
  assert.equal(audioChPatch.status, 200);
  const audioChGet = await api('GET', '/api/mcus/hn1/conferences/1000/audio-channels');
  assert.equal(audioChGet.status, 200);
  assert.equal(audioChGet.body.enabled, true);
  assert.equal(audioChGet.body.channels.length, 2);

  // giveFloor clears requestingFloor on simulator (participant 201 was moved to 1001 in earlier test)
  const floorRes = await api('POST', '/api/mcus/hn1/conferences/1001/participants/action', { action: 'giveFloor', ids: ['201'] });
  assert.equal(floorRes.status, 200);
  const detail1001 = (await api('GET', '/api/mcus/hn1/conferences/1001')).body;
  const p201 = detail1001.participants.find((p) => p.id === '201');
  assert.equal(p201.isLecturer, true);
  assert.equal(p201.requestingFloor, false);

  // CDR & Recordings list/download/delete
  const cdr = await api('GET', '/api/mcus/hn1/cdr');
  assert.equal(cdr.status, 200);
  assert.ok(Array.isArray(cdr.body.records) && cdr.body.records.length >= 1);

  const recs = await api('GET', '/api/mcus/hn1/recordings');
  assert.equal(recs.status, 200);
  assert.ok(recs.body.items.length >= 2);
  const dl = await fetch(`${base}/api/mcus/hn1/recordings/rec_1000_01/download`);
  assert.equal(dl.status, 200);
  assert.match(await dl.text(), /VINTEO-SIM-RECORDING/);
  const delRec = await api('DELETE', '/api/mcus/hn1/recordings/rec_1000_02');
  assert.equal(delRec.status, 200);

  // Purgatory & spectators
  assert.equal((await api('POST', '/api/mcus/hn1/conferences/1000/purgatory/777')).status, 200);
  assert.equal((await api('DELETE', '/api/mcus/hn1/conferences/1000/purgatory/777')).status, 200);
  assert.equal((await api('PATCH', '/api/mcus/hn1/conferences/1000/spectators', { mute: true })).status, 200);

  // System status reports real MCU host & honest nullable diskPct
  const sys = await api('GET', '/api/mcus/hn1/system/status');
  assert.equal(sys.status, 200);
  assert.equal(sys.body.diskPct, null);
  assert.equal(sys.body.telemetrySource, 'console-host');
  assert.equal(sys.body.nodes[0].host, new URL(mock.baseUrl).host);
  assert.equal(sys.body.nodes[0].name, 'Vinteo HN-01');
});

test('security hardening: webhook URL validation & branding logo magic-byte / SVG script filtering', async () => {
  assert.equal((await api('POST', '/api/mcus/hn1/webhooks', { name: 'Bad1', url: 'javascript:alert(1)' })).status, 400);
  assert.equal((await api('POST', '/api/mcus/hn1/webhooks', { name: 'Bad2', url: 'file:///etc/passwd' })).status, 400);
  assert.equal((await api('POST', '/api/mcus/hn1/webhooks', { name: 'Bad3', url: 'not-a-url' })).status, 400);
  assert.equal((await api('POST', '/api/mcus/hn1/webhooks', { name: 'LoopbackV4', url: 'http://127.0.0.1/hook' })).status, 400);
  assert.equal((await api('POST', '/api/mcus/hn1/webhooks', { name: 'Localhost', url: 'http://localhost:8080/hook' })).status, 400);
  assert.equal((await api('POST', '/api/mcus/hn1/webhooks', { name: 'LoopbackV6', url: 'http://[::1]/hook' })).status, 400);
  assert.equal((await api('POST', '/api/mcus/hn1/webhooks', { name: 'Private10', url: 'http://10.0.0.5/hook' })).status, 400);
  assert.equal((await api('POST', '/api/mcus/hn1/webhooks', { name: 'Private172', url: 'http://172.16.5.4/hook' })).status, 400);
  assert.equal((await api('POST', '/api/mcus/hn1/webhooks', { name: 'Private192', url: 'http://192.168.1.50/hook' })).status, 400);
  assert.equal((await api('POST', '/api/mcus/hn1/webhooks', { name: 'PrivateULA', url: 'http://[fd00::1]/hook' })).status, 400);
  assert.equal((await api('POST', '/api/mcus/hn1/webhooks', { name: 'PrivateMapped', url: 'http://[::ffff:192.168.1.1]/hook' })).status, 400);
  assert.equal((await api('POST', '/api/mcus/hn1/webhooks', { name: 'MetadataIP', url: 'http://169.254.169.254/latest/meta-data/' })).status, 400);
  assert.equal((await api('POST', '/api/mcus/hn1/webhooks', { name: 'MetadataHost', url: 'http://metadata.google.internal/computeMetadata/v1/' })).status, 400);
  assert.equal((await api('POST', '/api/mcus/hn1/webhooks', { name: 'CredsInUrl', url: 'https://user:pass@siem.example.local/hook' })).status, 400);
  const goodWh = await api('POST', '/api/mcus/hn1/webhooks', { name: 'SIEM', url: 'https://siem.example.local/hook' });
  assert.equal(goodWh.status, 200);

  // Security headers present globally & strict branding extensions enforced
  const healthRes = await fetch(`${base}/api/health`);
  assert.equal(healthRes.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(healthRes.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
  assert.match(healthRes.headers.get('content-security-policy') || '', /default-src 'self'/);

  const validPng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]).toString('base64');
  assert.equal((await api('POST', '/api/branding/logo', { data: validPng, ext: '.exe' })).status, 400);
  assert.equal((await api('POST', '/api/branding/background', { data: `data:image/bmp;base64,${validPng}` })).status, 400);
  assert.equal((await api('POST', '/api/branding/background', { data: validPng, ext: '.svg' })).status, 400);

  // Fake PNG payload rejected
  const fakePng = Buffer.from('not a real png file').toString('base64');
  assert.equal((await api('POST', '/api/branding/logo', { data: `data:image/png;base64,${fakePng}` })).status, 400);

  // Malicious SVG with <script>, <embed>, <!ENTITY>, or onload= rejected
  const xssSvg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>').toString('base64');
  assert.equal((await api('POST', '/api/branding/logo', { data: `data:image/svg+xml;base64,${xssSvg}` })).status, 400);
  const embedSvg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><embed src="evil"/></svg>').toString('base64');
  assert.equal((await api('POST', '/api/branding/logo', { data: `data:image/svg+xml;base64,${embedSvg}` })).status, 400);
  const onloadSvg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>').toString('base64');
  assert.equal((await api('POST', '/api/branding/logo', { data: `data:image/svg+xml;base64,${onloadSvg}` })).status, 400);

  // Valid PNG header accepted
  assert.equal((await api('POST', '/api/branding/logo', { data: `data:image/png;base64,${validPng}` })).status, 200);
});

test('security hardening: branding background public GET, auth write/delete, and default admin mustChangePassword flow', async () => {
  const prevInitPw = process.env.ADMIN_INITIAL_PASSWORD;
  delete process.env.ADMIN_INITIAL_PASSWORD;
  const secDir = await mkdtemp(path.join(os.tmpdir(), 'vinteo-ops-bg-pw-'));
  const secured = await createApp(
    {
      dataDir: secDir,
      mcus: [],
      store: { type: 'memory' },
      auth: { enabled: true },
    },
    { logger: { warn() {}, error() {} } }
  );
  const addr = await secured.start(0, '127.0.0.1');
  const sbase = `http://127.0.0.1:${addr.port}`;

  try {
    const validPng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]).toString('base64');

    // Unauthenticated POST & DELETE to /api/branding/background are rejected (401)
    assert.equal(
      (
        await fetch(`${sbase}/api/branding/background`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ data: `data:image/png;base64,${validPng}` }),
        })
      ).status,
      401
    );
    assert.equal((await fetch(`${sbase}/api/branding/background`, { method: 'DELETE' })).status, 401);

    // Login as default seeded admin -> mustChangePassword is true
    const loginRes = await fetch(`${sbase}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'admin', password: 'admin' }),
    });
    assert.equal(loginRes.status, 200);
    const loginBody = await loginRes.json();
    assert.equal(loginBody.user.mustChangePassword, true);
    const cookie = (loginRes.headers.get('set-cookie') || '').split(';')[0];

    // Invalid PNG rejected, valid PNG accepted
    const fakePng = Buffer.from('not a png').toString('base64');
    assert.equal(
      (
        await fetch(`${sbase}/api/branding/background`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Cookie: cookie, Origin: sbase },
          body: JSON.stringify({ data: `data:image/png;base64,${fakePng}` }),
        })
      ).status,
      400
    );
    const uploadRes = await fetch(`${sbase}/api/branding/background`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie, Origin: sbase },
      body: JSON.stringify({ data: `data:image/png;base64,${validPng}` }),
    });
    assert.equal(uploadRes.status, 200);

    // Unauthenticated GET /api/branding/background succeeds for LoginScreen
    const pubBg = await fetch(`${sbase}/api/branding/background`);
    assert.equal(pubBg.status, 200);
    assert.match(pubBg.headers.get('content-type') || '', /image\/png/i);

    // Authenticated DELETE removes background and subsequent GET returns 404
    const delBg = await fetch(`${sbase}/api/branding/background`, {
      method: 'DELETE',
      headers: { Cookie: cookie, Origin: sbase },
    });
    assert.equal(delBg.status, 200);
    assert.equal((await fetch(`${sbase}/api/branding/background`)).status, 404);

    // Changing default password clears mustChangePassword
    const chPw = await fetch(`${sbase}/api/auth/password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie, Origin: sbase },
      body: JSON.stringify({ currentPassword: 'admin', newPassword: 'Str0ng!NewPass' }),
    });
    assert.equal(chPw.status, 200);
    const meAfter = await (await fetch(`${sbase}/api/auth/me`, { headers: { Cookie: cookie } })).json();
    assert.equal(meAfter.user.mustChangePassword, false);
  } finally {
    if (prevInitPw !== undefined) process.env.ADMIN_INITIAL_PASSWORD = prevInitPw;
    await secured.stop();
    await rm(secDir, { recursive: true, force: true });
  }
});

test('security hardening: cookie CSRF Origin guard & X-API-Key scrypt authentication with scopes', async () => {
  const { scryptSync } = await import('node:crypto');
  const hash = `scrypt$cs4lt$${scryptSync('Adm1nPass!', 'cs4lt', 32).toString('hex')}`;
  const authDir = await mkdtemp(path.join(os.tmpdir(), 'vinteo-ops-sec-'));
  const secured = await createApp({
    dataDir: authDir,
    mcus: [],
    store: { type: 'memory' },
    auth: { enabled: true, users: [{ user: 'admin', password: hash, role: 'admin' }] },
  });
  const addr = await secured.start(0, '127.0.0.1');
  const sbase = `http://127.0.0.1:${addr.port}`;

  try {
    // Login to obtain HttpOnly session cookie
    const loginRes = await fetch(`${sbase}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'admin', password: 'Adm1nPass!' }),
    });
    assert.equal(loginRes.status, 200);
    const cookie = (loginRes.headers.get('set-cookie') || '').split(';')[0];
    assert.ok(cookie.startsWith('vinteo_ops_session='));

    // Cross-origin POST with valid cookie is rejected with 403
    const evilOrigin = await fetch(`${sbase}/api/oauth-keys`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookie,
        Origin: 'https://evil.attacker.example',
      },
      body: JSON.stringify({ name: 'EvilKey', type: 'apikey' }),
    });
    assert.equal(evilOrigin.status, 403);

    // Cross-site Sec-Fetch-Site with valid cookie is rejected with 403
    const evilFetchSite = await fetch(`${sbase}/api/oauth-keys`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookie,
        'Sec-Fetch-Site': 'cross-site',
      },
      body: JSON.stringify({ name: 'EvilKey2', type: 'apikey' }),
    });
    assert.equal(evilFetchSite.status, 403);

    // Same-origin POST creates a real API key and returns secretOnce once
    const createKey = await fetch(`${sbase}/api/oauth-keys`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookie,
        Origin: sbase,
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({ name: 'CI Monitor', type: 'apikey', scopes: ['console:read'] }),
    });
    assert.equal(createKey.status, 200);
    const keyBody = await createKey.json();
    assert.ok(typeof keyBody.secretOnce === 'string' && keyBody.secretOnce.startsWith('vtk_'));
    assert.equal('secretHash' in keyBody, false);

    // List endpoint never leaks secretHash
    const listRes = await fetch(`${sbase}/api/oauth-keys`, { headers: { Cookie: cookie } });
    const keys = await listRes.json();
    assert.equal(keys.length, 1);
    assert.equal('secretHash' in keys[0], false);

    // Valid X-API-Key accesses console-scoped endpoint, blocked on admin-only endpoint
    assert.equal((await fetch(`${sbase}/api/mcus`, { headers: { 'X-API-Key': keyBody.secretOnce } })).status, 200);
    assert.equal((await fetch(`${sbase}/api/users`, { headers: { 'X-API-Key': keyBody.secretOnce } })).status, 403);
    assert.equal((await fetch(`${sbase}/api/mcus`, { headers: { 'X-API-Key': 'vtk_wrong_key' } })).status, 401);
  } finally {
    await secured.stop();
    await rm(authDir, { recursive: true, force: true });
  }
});

test('large-scale simulator supports hundreds of endpoints across conference, directory, and licenses', async () => {
  const bigDir = await mkdtemp(path.join(os.tmpdir(), 'vinteo-big-sim-'));
  const bigMock = await startMockVinteo({ extraEndpoints: 250 });
  const bigApp = await createApp({
    dataDir: bigDir,
    auth: { enabled: false },
    mcus: [{ id: 'big', name: 'Vinteo Big Sim', baseUrl: bigMock.baseUrl, username: 'admin', password: 'pw', webhookToken: 'big' }],
    polling: { conferencesMs: 60_000, participantsMs: 60_000 },
    store: { type: 'memory' },
  }, { logger: { warn() {}, error() {} } });
  const addr = await bigApp.start(0, '127.0.0.1');
  const bbase = `http://127.0.0.1:${addr.port}`;

  try {
    const dirRes = await fetch(`${bbase}/api/mcus/big/directory`);
    assert.equal(dirRes.status, 200);
    const dir = await dirRes.json();
    assert.equal(dir.length, 258);

    const confRes = await fetch(`${bbase}/api/mcus/big/conferences/1000`);
    assert.equal(confRes.status, 200);
    const detail = await confRes.json();
    assert.ok(detail.participants.length >= 210);
    assert.ok(detail.participants.some((p) => !p.online));
    assert.ok(detail.participants.some((p) => p.requestingFloor));

    const licRes = await fetch(`${bbase}/api/mcus/big/licenses`);
    assert.equal(licRes.status, 200);
    const lic = await licRes.json();
    const totalUsed = (lic.fullHd?.used || 0) + (lic.hd?.used || 0) + (lic.webRtc720?.used || 0);
    assert.ok(totalUsed >= 150);
    assert.ok(lic.fullHd.total > lic.fullHd.used);
    assert.ok(lic.hd.total > lic.hd.used);
    assert.ok(lic.webRtc720.total > lic.webRtc720.used);
  } finally {
    await bigApp.stop();
    await bigMock.close();
    await rm(bigDir, { recursive: true, force: true });
  }
});

test('Vinteo 2.42.4 Part 1/2/3: lock/PIN, per-participant controls, MCU admin CRUD, diagnostic CDR, recordings & chat', async () => {
  // Part 1: Lock with openConference/pin/allowAnonymousCalls & generate PIN
  const pinRes = await api('GET', '/api/mcus/hn1/conferences/pin');
  assert.equal(pinRes.status, 200);
  assert.ok(typeof pinRes.body.pin === 'string' && pinRes.body.pin.length >= 4);

  const lockRes = await api('POST', '/api/mcus/hn1/conferences/1000/lock', {
    openConference: false,
    allowAnonymousCalls: false,
    pin: '654321',
  });
  assert.equal(lockRes.status, 200);
  const confAfterLock = (await api('GET', '/api/mcus/hn1/conferences/1000')).body.conference;
  assert.equal(confAfterLock.openConference, false);
  assert.equal(confAfterLock.allowAnonymousCalls, false);

  // Part 1: mute-guests uses native notLecturer: true
  const mgRes = await api('POST', '/api/mcus/hn1/conferences/1000/mute-guests', { on: true });
  assert.equal(mgRes.status, 200);

  // Part 1: per-participant stopPresentation hits v2 connections presentation endpoint
  const spRes = await api('POST', '/api/mcus/hn1/conferences/1000/participants/action', {
    action: 'stopPresentation',
    ids: ['101'],
  });
  assert.equal(spRes.status, 200);

  // Part 2: Gateways CRUD
  const gwCreate = await api('POST', '/api/mcus/hn1/gateways', {
    name: 'SIP-GW-Test',
    protocol: 'SIP',
    address: '10.20.30.40',
    port: 5060,
    prefix: '9',
    bandwidth: 2048,
    tls: true,
  });
  assert.equal(gwCreate.status, 200);
  const gwId = gwCreate.body.id;
  assert.equal((await api('PATCH', `/api/mcus/hn1/gateways/${gwId}`, { enabled: false })).status, 200);
  assert.equal((await api('DELETE', `/api/mcus/hn1/gateways/${gwId}`)).status, 200);

  // Part 2: MCU Schedules & Temporary Conference
  const schCreate = await api('POST', '/api/mcus/hn1/schedules', {
    conference: '1000',
    description: 'Weekly MCU Sync',
    startTime: new Date(Date.now() + 3600e3).toISOString(),
  });
  assert.equal(schCreate.status, 200);
  const schList = await api('GET', '/api/mcus/hn1/schedules');
  assert.equal(schList.status, 200);
  assert.ok(Array.isArray(schList.body) && schList.body.length >= 1);
  assert.equal((await api('POST', '/api/mcus/hn1/schedules/temporary', { description: 'Temp Room 2.42', startTime: new Date(Date.now() + 7200e3).toISOString() })).status, 200);

  // Part 2: Webhooks v2 daemon, event types, enable/disable/ping, events
  assert.equal((await api('GET', '/api/mcus/hn1/webhooks/daemon')).status, 200);
  assert.equal((await api('GET', '/api/mcus/hn1/webhooks/events/types')).status, 200);
  assert.equal((await api('GET', '/api/mcus/hn1/webhooks/events')).status, 200);
  const wh = await api('POST', '/api/mcus/hn1/webhooks', { name: 'V2Hook', url: 'https://hook.example.local/v2' });
  assert.equal(wh.status, 200);
  assert.equal((await api('POST', `/api/mcus/hn1/webhooks/${wh.body.id}/disable`)).status, 200);
  assert.equal((await api('POST', `/api/mcus/hn1/webhooks/${wh.body.id}/enable`)).status, 200);
  assert.equal((await api('POST', `/api/mcus/hn1/webhooks/${wh.body.id}/ping`)).status, 200);

  // Part 2: MCU Accounts, Account Groups, Address Book, MCU Users, MCU API Keys
  assert.equal((await api('POST', '/api/mcus/hn1/accounts', { number: '8801', description: 'Room 8801', type: 'sip' })).status, 200);
  assert.equal((await api('PATCH', '/api/mcus/hn1/accounts/8801', { description: 'Room 8801 Updated' })).status, 200);
  assert.equal((await api('POST', '/api/mcus/hn1/accounts/delete', { numbers: ['8801'] })).status, 200);
  assert.equal((await api('GET', '/api/mcus/hn1/account-groups')).status, 200);
  assert.equal((await api('GET', '/api/mcus/hn1/address-book')).status, 200);
  assert.equal((await api('GET', '/api/mcus/hn1/vinteo-users')).status, 200);
  const mcuKey = await api('POST', '/api/mcus/hn1/vinteo-api-keys', { name: 'CI MCU Key' });
  assert.equal(mcuKey.status, 200);
  assert.ok(typeof mcuKey.body.token === 'string' && mcuKey.body.token.length > 0);

  // Part 3: Advanced Participant Controls (Settings, Watermark, Titer, StatusBar, Personal Layout, Audio Channels, Snapshot, Hide/Show)
  assert.equal((await api('GET', '/api/mcus/hn1/conferences/1000/participants/101/settings')).status, 200);
  assert.equal((await api('PATCH', '/api/mcus/hn1/conferences/1000/participants/101/settings', { txBandwidth: 2048 })).status, 200);
  assert.equal((await api('PATCH', '/api/mcus/hn1/conferences/1000/participants/101/watermark', { watermark: 'VIP' })).status, 200);
  assert.equal((await api('POST', '/api/mcus/hn1/conferences/1000/participants/101/titer', { text: 'VIP Room', duration: 6 })).status, 200);
  assert.equal((await api('POST', '/api/mcus/hn1/conferences/1000/participants/101/status-bar', { text: 'Notice' })).status, 200);
  assert.equal((await api('POST', '/api/mcus/hn1/conferences/1000/participants/101/layout', { layout: '2', cells: ['102', '101'] })).status, 200);
  assert.equal((await api('GET', '/api/mcus/hn1/conferences/1000/participants/101/layout')).status, 200);
  assert.equal((await api('PATCH', '/api/mcus/hn1/conferences/1000/participants/101/audio-channels', { listenChannel: 'vi' })).status, 200);
  assert.equal((await api('POST', '/api/mcus/hn1/conferences/1000/participants/action', { action: 'hide', ids: ['101'] })).status, 200);
  assert.equal((await api('POST', '/api/mcus/hn1/conferences/1000/participants/action', { action: 'show', ids: ['101'] })).status, 200);
  const snapRes = await fetch(`${base}/api/mcus/hn1/conferences/1000/participants/101/snapshot?direction=in`);
  assert.equal(snapRes.status, 200);

  // Part 3: Recording Config, Moderator, Chat
  assert.equal((await api('GET', '/api/mcus/hn1/conferences/1000/recording-config')).status, 200);
  assert.equal((await api('PATCH', '/api/mcus/hn1/conferences/1000/recording-config', { resolution: '1920x1080', fps: 30 })).status, 200);
  assert.equal((await api('PATCH', '/api/mcus/hn1/conferences/1000/moderator', { moderator: '101' })).status, 200);
  const msg = await api('POST', '/api/mcus/hn1/conferences/1000/chat', { text: 'Xin chào hội nghị' });
  assert.equal(msg.status, 200);
  const chatList = await api('GET', '/api/mcus/hn1/conferences/1000/chat');
  assert.equal(chatList.status, 200);
  assert.ok(Array.isArray(chatList.body) && chatList.body.length >= 1);

  // Part 3: Diagnostic CDR BYE packet & Server CDR Reports + Recording Conversions/Protocols/Thumbnail
  const cdrList = (await api('GET', '/api/mcus/hn1/cdr')).body;
  const firstCdr = (cdrList.records || cdrList.data || cdrList)[0];
  assert.ok(firstCdr && firstCdr.id);
  const bye = await api('GET', `/api/mcus/hn1/cdr/bye-packets/${firstCdr.id}`);
  assert.equal(bye.status, 200);
  assert.match(bye.body.packet, /BYE/);
  const rep = await api('POST', '/api/mcus/hn1/cdr/reports', { from: '2025-01-01', to: '2025-12-31', format: 'csv' });
  assert.equal(rep.status, 200);
  assert.equal((await api('GET', '/api/mcus/hn1/cdr/reports')).status, 200);

  const thumbRes = await fetch(`${base}/api/mcus/hn1/recordings/rec_1000_01/thumbnail`);
  assert.equal(thumbRes.status, 200);
  assert.equal((await api('GET', '/api/mcus/hn1/recordings/rec_1000_01/conversions')).status, 200);
  assert.equal((await api('GET', '/api/mcus/hn1/recordings/rec_1000_01/protocols')).status, 200);
});

test('security hardening: trustProxy gating on X-Forwarded-For lockout & allowPrivateWebhooks override', async () => {
  const { scryptSync } = await import('node:crypto');
  const hash = `scrypt$tp4lt$${scryptSync('Adm1nPass!', 'tp4lt', 32).toString('hex')}`;
  const tpDir = await mkdtemp(path.join(os.tmpdir(), 'vinteo-ops-tp-'));
  const secured = await createApp({
    dataDir: tpDir,
    mcus: [{ id: 'hn1', name: 'HN1', baseUrl: mock.baseUrl, username: 'admin', password: 'pw' }],
    store: { type: 'memory' },
    trustProxy: false,
    allowPrivateWebhooks: true,
    auth: { enabled: true, users: [{ user: 'admin', password: hash, role: 'admin' }] },
  }, { logger: { warn() {}, error() {} } });
  const addr = await secured.start(0, '127.0.0.1');
  const sbase = `http://127.0.0.1:${addr.port}`;

  try {
    // allowPrivateWebhooks: true allows private RFC1918 LAN webhooks while still rejecting loopback
    const priv = await fetch(`${sbase}/api/mcus/hn1/webhooks`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Basic ${Buffer.from('admin:Adm1nPass!').toString('base64')}`,
      },
      body: JSON.stringify({ name: 'LanHook', url: 'https://192.168.1.50/hook' }),
    });
    assert.equal(priv.status, 200);
    const loop = await fetch(`${sbase}/api/mcus/hn1/webhooks`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Basic ${Buffer.from('admin:Adm1nPass!').toString('base64')}`,
      },
      body: JSON.stringify({ name: 'LoopHook', url: 'http://127.0.0.1/hook' }),
    });
    assert.equal(loop.status, 400);

    // 5 bad logins with varying X-Forwarded-For headers should still lock out socket IP when trustProxy=false
    for (let i = 0; i < 5; i++) {
      const r = await fetch(`${sbase}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': `203.0.113.${10 + i}` },
        body: JSON.stringify({ username: 'admin', password: 'wrong' }),
      });
      assert.equal(r.status, 401);
    }
    const locked = await fetch(`${sbase}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '203.0.113.99' },
      body: JSON.stringify({ username: 'admin', password: 'wrong' }),
    });
    assert.equal(locked.status, 429);
  } finally {
    await secured.stop();
    await rm(tpDir, { recursive: true, force: true });
  }
});

test('participant role action promotes/demotes moderator without changing lecturer', async () => {
  const before = (await api('GET', '/api/mcus/hn1/conferences/1000')).body.participants;
  const p102Before = before.find((p) => p.id === '102');
  const p103Before = before.find((p) => p.id === '103');
  assert.equal(p102Before.isLecturer, true);
  assert.equal(p103Before.isModerator, false);

  const promote = await api('POST', '/api/mcus/hn1/conferences/1000/participants/action', {
    action: 'role',
    ids: ['103'],
    on: true,
  });
  assert.equal(promote.status, 200);

  const afterPromote = (await api('GET', '/api/mcus/hn1/conferences/1000')).body.participants;
  const p102Mid = afterPromote.find((p) => p.id === '102');
  const p103Mid = afterPromote.find((p) => p.id === '103');
  assert.equal(p103Mid.isModerator, true);
  assert.equal(p103Mid.isLecturer, false);
  assert.equal(p102Mid.isLecturer, true);

  const demote = await api('POST', '/api/mcus/hn1/conferences/1000/participants/action', {
    action: 'role',
    ids: ['103'],
    on: false,
  });
  assert.equal(demote.status, 200);

  const afterDemote = (await api('GET', '/api/mcus/hn1/conferences/1000')).body.participants;
  const p103After = afterDemote.find((p) => p.id === '103');
  assert.equal(p103After.isModerator, false);
  assert.equal(afterDemote.find((p) => p.id === '102').isLecturer, true);
});

test('disconnect resolves prefixed/ephemeral participant IDs from bare address', async () => {
  const conf1000 = mock.state.data.conferences[1000];
  conf1000.participants.push({
    id: 'SIP/10.9.8.7-5060',
    number: 'SIP/10.9.8.7-5060',
    displayName: 'Ephemeral SIP',
    type: 'SIP',
    isOnline: true,
    params: { mic: true, camera: true, audio: true, video: true },
  });

  const res = await api('POST', '/api/mcus/hn1/conferences/1000/participants/action', {
    action: 'disconnect',
    ids: ['10.9.8.7'],
    on: false,
  });
  assert.equal(res.status, 200);
  const lastDisc = mock.lastCall('/api/v1/disconnect');
  assert.ok(lastDisc.body.participants.includes('SIP/10.9.8.7-5060'));
  assert.equal(conf1000.participants.find((p) => p.id === 'SIP/10.9.8.7-5060').isOnline, false);
});

test('cancelling via disconnect while invite is in-flight suppresses dialOut', async () => {
  const conf1000 = mock.state.data.conferences[1000];
  conf1000.participants = conf1000.participants.filter((p) => p.id !== '513');

  const adapter = app.hub.get('hn1').adapter;
  const origAdd = adapter.addParticipants.bind(adapter);
  adapter.addParticipants = async (confId, nums) => {
    await origAdd(confId, nums);
    // Simulate user clicking "Hủy" before invite reaches dialOut
    await api('POST', '/api/mcus/hn1/conferences/1000/participants/action', {
      action: 'disconnect',
      ids: ['513'],
      on: false,
    });
  };

  try {
    const inv = await api('POST', '/api/mcus/hn1/conferences/1000/invite', { numbers: ['513'] });
    assert.equal(inv.status, 200);
    assert.deepEqual(inv.body.called, []);
    const p513 = conf1000.participants.find((p) => p.id === '513');
    assert.ok(p513);
    assert.equal(p513.isOnline, false);
  } finally {
    adapter.addParticipants = origAdd;
  }
});

test('Recording Vinteo 2.42.4 compliance: validation, conversions, bulk-delete', async () => {
  // 1. Inactive conference (1001) rejects start recording with 422
  await api('POST', '/api/mcus/hn1/conferences/1001/stop', {});
  const recInactive = await api('POST', '/api/mcus/hn1/conferences/1001/recording', { on: true });
  assert.equal(recInactive.status, 422);

  // 2. Active conference (1000) toggles recording cleanly
  assert.equal((await api('POST', '/api/mcus/hn1/conferences/1000/recording', { on: true })).status, 200);
  assert.equal((await api('GET', '/api/mcus/hn1/conferences/1000')).body.conference.recording, true);
  assert.equal((await api('POST', '/api/mcus/hn1/conferences/1000/recording', { on: false })).status, 200);

  // 3. Recording config PATCH strips unknown legacy fields (fps) & accepts Vinteo 2.42.4 fields
  const recCfgRes = await api('PATCH', '/api/mcus/hn1/conferences/1000/recording-config', {
    resolution: '1920x1080',
    bandwidth: 4096,
    onlyAudio: false,
    recordProtocols: true,
    fps: 60,
  });
  assert.equal(recCfgRes.status, 200);
  const lastRecPatch = mock.lastCall('/api/v1/recording/1000');
  assert.equal(lastRecPatch.body.resolution, '1920x1080');
  assert.equal(lastRecPatch.body.bandwidth, 4096);
  assert.equal(lastRecPatch.body.recordProtocols, true);
  assert.equal('fps' in lastRecPatch.body, false);

  // 4. Recording conversions (availableFormats, create with { format } only, download, delete)
  const convList = await api('GET', '/api/mcus/hn1/recordings/rec_1000_01/conversions');
  assert.equal(convList.status, 200);
  assert.ok(Array.isArray(convList.body.conversions));
  assert.ok(Array.isArray(convList.body.availableFormats) && convList.body.availableFormats.length >= 1);
  assert.equal((await api('POST', '/api/mcus/hn1/recordings/rec_1000_01/conversions', {})).status, 400);
  const convCreated = await api('POST', '/api/mcus/hn1/recordings/rec_1000_01/conversions', { format: 'mp3' });
  assert.equal(convCreated.status, 200);
  assert.ok(convCreated.body.id);
  const convDl = await fetch(`${base}/api/mcus/hn1/recording-conversions/${convCreated.body.id}/download`);
  assert.equal(convDl.status, 200);
  assert.equal((await api('DELETE', `/api/mcus/hn1/recording-conversions/${convCreated.body.id}`)).status, 200);

  // 5. Bulk-delete recordings sends { recordings: [...] } to Vinteo v2
  mock.state.data.recordings.push({
    id: 9901,
    conferenceNumber: '1000',
    description: 'Temp Recording',
    startedAt: new Date().toISOString(),
    duration: 10,
    fileSize: 1024,
  });
  const bulkDel = await api('POST', '/api/mcus/hn1/recordings/bulk-delete', { ids: ['9901'] });
  assert.equal(bulkDel.status, 200);
  const lastBulk = mock.lastCall('/api/v2/recordings/bulkDelete');
  assert.deepEqual(lastBulk.body.recordings, [9901]);
});

test('Raised Hands: dismissFloor suppresses sticky MCU flag until newer requestWordTs and giveFloor clears it', async () => {
  const conf1000 = mock.state.data.conferences[1000];
  const p101 = conf1000.participants.find((p) => p.id === '101');
  assert.ok(p101);
  p101.isOnline = true;
  p101.requestWord = true;
  p101.requestWordTs = 1000;

  const before = (await api('GET', '/api/mcus/hn1/conferences/1000')).body;
  assert.equal(before.participants.find((p) => p.id === '101').requestingFloor, true);

  // Dismiss floor request
  const dismissRes = await api('POST', '/api/mcus/hn1/conferences/1000/participants/action', {
    action: 'dismissFloor',
    ids: ['101'],
  });
  assert.equal(dismissRes.status, 200);

  // Even if MCU keeps returning sticky requestWord: true with the same requestWordTs, hub suppresses it
  p101.requestWord = true;
  p101.requestWordTs = 1000;
  const afterDismiss = (await api('GET', '/api/mcus/hn1/conferences/1000')).body;
  assert.equal(afterDismiss.participants.find((p) => p.id === '101').requestingFloor, false);

  // A newer raise-hand event (higher requestWordTs) must reappear
  p101.requestWord = true;
  p101.requestWordTs = 2000;
  const afterReRaise = (await api('GET', '/api/mcus/hn1/conferences/1000')).body;
  assert.equal(afterReRaise.participants.find((p) => p.id === '101').requestingFloor, true);

  // giveFloor enables mic, appoints lecturer, and clears requestingFloor
  p101.params.mic = false;
  const giveRes = await api('POST', '/api/mcus/hn1/conferences/1000/participants/action', {
    action: 'giveFloor',
    ids: ['101'],
  });
  assert.equal(giveRes.status, 200);
  const afterGive = (await api('GET', '/api/mcus/hn1/conferences/1000')).body;
  const p101After = afterGive.participants.find((p) => p.id === '101');
  assert.equal(p101After.requestingFloor, false);
  assert.equal(p101After.media.mic, true);
  assert.equal(p101After.isLecturer, true);
});

test('Live Monitor WS session sharing operator IP does not collide with H323/SIP directory endpoint', async () => {
  const conf1000 = mock.state.data.conferences[1000];
  conf1000.participants.push(
    {
      id: 'SIP/192.168.100.71-0x14cac7157c00',
      number: 'SIP/192.168.100.71-0x14cac7157c00',
      displayName: 'Giám sát 01',
      type: 'WS',
      isOnline: true,
      params: { mic: false, camera: false, audio: true, video: true },
    },
    {
      id: 'H323/192.168.100.71',
      number: 'H323/192.168.100.71',
      displayName: 'TUANNV',
      type: 'H323',
      isOnline: true,
      params: { mic: true, camera: true, audio: true, video: true },
    }
  );

  // Disconnecting bare IP 192.168.100.71 must disconnect H323/192.168.100.71, NOT the WS monitor session
  const discRes = await api('POST', '/api/mcus/hn1/conferences/1000/participants/action', {
    action: 'disconnect',
    ids: ['192.168.100.71'],
    on: false,
  });
  assert.equal(discRes.status, 200);
  const wsMonitor = conf1000.participants.find((p) => p.id === 'SIP/192.168.100.71-0x14cac7157c00');
  const h323Endpoint = conf1000.participants.find((p) => p.id === 'H323/192.168.100.71');
  assert.equal(h323Endpoint.isOnline, false);
  assert.equal(wsMonitor.isOnline, true);
});

test('retained offline endpoints: failed dial & dropped disconnect stay in table for fast_call redial or remove', async () => {
  const mcu = app.hub.get('hn1');
  const origDial = mcu.adapter.dialAddress.bind(mcu.adapter);

  // 1. Simulate unreachable direct-dial failure -> endpoint must stay offline in table with clean ID & preserved name
  mcu.adapter.dialAddress = async () => {
    throw new Error('Unreachable endpoint');
  };
  try {
    const failRes = await api('POST', '/api/mcus/hn1/conferences/1000/dial', {
      address: '192.168.100.73',
      protocol: 'SIP',
      name: 'Điểm cầu 73',
    });
    assert.equal(failRes.status, 500);
  } finally {
    mcu.adapter.dialAddress = origDial;
  }

  const afterFail = (await api('GET', '/api/mcus/hn1/conferences/1000')).body;
  const retainedRow = afterFail.participants.find((p) => p.id === 'SIP/192.168.100.73');
  assert.ok(retainedRow, 'Failed direct-dial endpoint should remain in participant table');
  assert.equal(retainedRow.online, false);
  assert.equal(retainedRow.name, 'Điểm cầu 73');
  assert.equal(retainedRow.protocol, 'SIP');

  // 2. Redialing the retained external endpoint must invoke /api/v1/fast_call
  const redialRes = await api('POST', '/api/mcus/hn1/conferences/1000/participants/action', {
    action: 'call',
    ids: ['SIP/192.168.100.73'],
    on: true,
  });
  assert.equal(redialRes.status, 200);
  assert.deepEqual(mock.lastCall('/api/v1/fast_call').body, {
    conference: '1000',
    number: '192.168.100.73',
    type: 'SIP',
  });

  // 3. Disconnecting when Vinteo drops the external participant from /api/v1/participants still keeps it offline
  const discRes = await api('POST', '/api/mcus/hn1/conferences/1000/participants/action', {
    action: 'disconnect',
    ids: ['SIP/192.168.100.73'],
    on: false,
  });
  assert.equal(discRes.status, 200);
  const conf1000 = mock.state.data.conferences[1000];
  conf1000.participants = conf1000.participants.filter(
    (p) => p.id !== '192.168.100.73' && p.id !== 'SIP/192.168.100.73'
  );
  const afterDrop = (await api('GET', '/api/mcus/hn1/conferences/1000')).body;
  const stillThere = afterDrop.participants.find((p) => p.id === 'SIP/192.168.100.73');
  assert.ok(stillThere, 'Disconnected external endpoint dropped by MCU should stay offline in table');
  assert.equal(stillThere.online, false);

  // 4. Explicit remove clears it permanently
  const rmRes = await api('POST', '/api/mcus/hn1/conferences/1000/participants/action', {
    action: 'remove',
    ids: ['SIP/192.168.100.73'],
  });
  assert.equal(rmRes.status, 200);
  const afterRemove = (await api('GET', '/api/mcus/hn1/conferences/1000')).body;
  assert.equal(
    afterRemove.participants.some((p) => p.id === 'SIP/192.168.100.73'),
    false,
    'Explicitly removed endpoint should disappear from table'
  );
});

test('security headers: CSP blocks inline scripts and enforces nosniff', async () => {
  const r = await fetch(base + '/api/health');
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(r.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
  const csp = r.headers.get('content-security-policy') || '';
  assert.match(csp, /script-src 'self';/);
  assert.equal(csp.includes("script-src 'self' 'unsafe-inline'"), false);
});

test('re-inviting previously removed participant via /invite and /groups/:id/invite restores table visibility', async () => {
  // Ensure 514 is in conference 1000 first, then explicitly remove it
  await api('POST', '/api/mcus/hn1/conferences/1000/invite', { numbers: ['514'] });
  const rmRes = await api('POST', '/api/mcus/hn1/conferences/1000/participants/action', {
    action: 'remove',
    ids: ['514'],
  });
  assert.equal(rmRes.status, 200);

  const afterRemove = (await api('GET', '/api/mcus/hn1/conferences/1000')).body;
  assert.equal(afterRemove.participants.some((p) => p.id === '514'), false);

  // Simulate invite where dialOut does not immediately bring 514 online
  const mcu = app.hub.get('hn1');
  const origDialOut = mcu.adapter.dialOut.bind(mcu.adapter);
  mcu.adapter.dialOut = async () => ({ ok: true });
  try {
    const reinvite = await api('POST', '/api/mcus/hn1/conferences/1000/invite', { numbers: ['514'] });
    assert.equal(reinvite.status, 200);
  } finally {
    mcu.adapter.dialOut = origDialOut;
  }

  const afterReinvite = (await api('GET', '/api/mcus/hn1/conferences/1000')).body;
  assert.equal(
    afterReinvite.participants.some((p) => p.id === '514'),
    true,
    'Re-invited endpoint should be undismissed and visible in table even before coming online'
  );

  // Also test branch group invite clears dismissed state
  const grp = await api('POST', '/api/groups', { name: 'Branch Undismiss Test' });
  assert.equal(grp.status, 200);
  const addMember = await api('POST', `/api/groups/${grp.body.id}/members`, {
    members: [{ mcu: 'hn1', number: '514' }],
  });
  assert.equal(addMember.status, 200);
  await api('POST', '/api/mcus/hn1/conferences/1000/participants/action', {
    action: 'remove',
    ids: ['514'],
  });
  mcu.adapter.dialOut = async () => ({ ok: true });
  try {
    const grpInvite = await api('POST', `/api/groups/${grp.body.id}/invite`, {
      mcu: 'hn1',
      conf: '1000',
    });
    assert.equal(grpInvite.status, 200);
  } finally {
    mcu.adapter.dialOut = origDialOut;
  }
  const afterGrpInvite = (await api('GET', '/api/mcus/hn1/conferences/1000')).body;
  assert.equal(
    afterGrpInvite.participants.some((p) => p.id === '514'),
    true,
    'Group re-invite should clear dismissed state for branch accounts'
  );
});

test('scheduler autoRecord: runNow starts conference and activates MCU recording', async () => {
  const startAt = new Date(Date.now() + 60_000).toISOString();
  const createRes = await api('POST', '/api/schedules', {
    title: 'Auto Record Meeting',
    mcu: 'hn1',
    conf: '1001',
    startAt,
    autoRecord: true,
  });
  assert.equal(createRes.status, 200);
  assert.equal(createRes.body.autoRecord, true);

  const runRes = await api('POST', `/api/schedules/${createRes.body.id}/run-now`, {});
  assert.equal(runRes.status, 200);
  assert.equal(runRes.body.ok, true);
  assert.equal(mock.state.data.conferences[1001].active, true);
  assert.equal(mock.state.data.conferences[1001].recording, true);

  // Stop conference 1001 afterwards to keep simulator clean
  await api('POST', '/api/mcus/hn1/conferences/1001/stop', {});
});

