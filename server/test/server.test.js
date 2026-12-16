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
  assert.equal(body[0].status.version, '2.42.11');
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
  assert.deepEqual(mock.lastCall('/api/v1/fast_call').body, { conference: 1000, number: '10.1.2.3', type: 'H323' });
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

test('SSE pushes the watched conference after an action', async () => {
  const got = waitEvent('/api/events?watch=hn1:1000', 'conference', (d) => d.participants.some((p) => p.id === '102' && !p.media.camera));
  await new Promise((r) => setTimeout(r, 150));
  await api('POST', '/api/mcus/hn1/conferences/1000/participants/action', { action: 'camera', ids: ['102'], on: false });
  const d = await got;
  assert.equal(d.conference.id, '1000');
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

  // Media config round-trip
  const cfgRes = await api('PUT', '/api/mcus/hn1/conferences/1000/media-config', {
    audioChannels: 4,
    maxBandwidthTx: 4096,
    maxBandwidthRx: 3072,
  });
  assert.equal(cfgRes.status, 200);
  const afterCfg = (await api('GET', '/api/mcus/hn1/conferences/1000')).body;
  assert.equal(afterCfg.conference.audioChannels, 4);
  assert.equal(afterCfg.conference.maxBandwidthTx, 4096);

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
  const goodWh = await api('POST', '/api/mcus/hn1/webhooks', { name: 'SIEM', url: 'https://siem.example.local/hook' });
  assert.equal(goodWh.status, 200);

  // Fake PNG payload rejected
  const fakePng = Buffer.from('not a real png file').toString('base64');
  assert.equal((await api('POST', '/api/branding/logo', { data: `data:image/png;base64,${fakePng}` })).status, 400);

  // Malicious SVG with <script> or onload= rejected
  const xssSvg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>').toString('base64');
  assert.equal((await api('POST', '/api/branding/logo', { data: `data:image/svg+xml;base64,${xssSvg}` })).status, 400);
  const onloadSvg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>').toString('base64');
  assert.equal((await api('POST', '/api/branding/logo', { data: `data:image/svg+xml;base64,${onloadSvg}` })).status, 400);

  // Valid PNG header accepted
  const validPng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]).toString('base64');
  assert.equal((await api('POST', '/api/branding/logo', { data: `data:image/png;base64,${validPng}` })).status, 200);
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


