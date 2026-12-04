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
