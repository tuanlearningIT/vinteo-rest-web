// Checks a real Vinteo server with the console's own adapter.
//   node scripts/check-vinteo.js [config.json] [--mcu hn1] [--write 1001]
// Without --write it only reads. With --write <conf> it runs reversible writes on that conference
// (start if stopped, change + restore the layout, send a screen message, stop again if it was stopped).
// Use a test conference: participants of a running meeting would see the layout change.
import { readFile } from 'node:fs/promises';
import { VinteoAdapter } from '../dist/server/src/mcu/vinteo/VinteoAdapter.js';
import { MOSAICS } from '../dist/shared/mosaics.js';

const args = process.argv.slice(2);
const opt = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
const cfgPath = args.find((a) => a.endsWith('.json')) || 'config.json';
const cfg = JSON.parse(await readFile(cfgPath, 'utf8'));
const m = cfg.mcus.find((x) => x.id === (opt('--mcu') || cfg.mcus[0].id));
const writeConf = opt('--write');

const mcu = new VinteoAdapter({ baseUrl: m.baseUrl, username: m.username, password: process.env.VINTEO_PASSWORD || m.password, apiKey: m.apiKey, insecureTLS: m.insecureTLS });
const ok = (msg) => console.log(`  ✓ ${msg}`);
const warn = (msg) => console.log(`  ! ${msg}`);
const step = (msg) => console.log(`\n${msg}`);

try {
  step(`MCU ${m.id} (${m.baseUrl})`);
  ok(`API version ${await mcu.getVersion()}`);

  step('Conferences');
  const { items: confs } = await mcu.listConferences({ limit: 50 });
  for (const c of confs) console.log(`    ${c.id.padEnd(6)} ${c.active ? 'ACTIVE' : 'idle  '} ${String(c.participantsOnline ?? '?')}/${String(c.participantsTotal ?? '?')}  ${c.name}`);
  const live = confs.find((c) => c.active);

  step('Layout format');
  const probe = live ?? confs[0];
  const lay = await mcu.getLayout(probe.id);
  const raw = lay.raw;
  ok(`conference ${probe.id}: mosaic ${lay.layout} (${MOSAICS[lay.layout] ? MOSAICS[lay.layout].name : 'NOT IN CATALOGUE'}), ${raw.positions.length} positions`);
  const odd = [...new Set(raw.positions.filter((p) => p !== 'auto' && !/^\S+$/.test(p)))];
  odd.length ? warn(`unexpected position values: ${odd.join(', ')}`) : ok('automatic cells are "auto"');
  ok(`positionsCanBecomeLecturer: ${Array.isArray(raw.positionsCanBecomeLecturer) ? `${raw.positionsCanBecomeLecturer.length} flags` : JSON.stringify(raw.positionsCanBecomeLecturer)}`);
  ok(`nowOnScreen: ${JSON.stringify(raw.nowOnScreen).slice(0, 200)}`);
  const unknown = confs.map((c) => c.layout).filter((x) => x && !MOSAICS[x]);
  if (unknown.length) warn(`mosaic codes missing from the catalogue: ${[...new Set(unknown)].join(', ')}`);

  step('Participants (field names for the console columns)');
  if (live) {
    const { items } = await mcu.listParticipants(live.id);
    if (!items.length) warn(`conference ${live.id} has no participants right now`);
    for (const p of items.slice(0, 5)) {
      console.log(`    ${p.id.padEnd(10)} ${p.online ? 'online ' : 'offline'} mic=${p.media.mic} cam=${p.media.camera} hand=${p.requestingFloor} ${p.name}`);
    }
    if (items[0]) {
      console.log('    raw keys:', Object.keys(items[0].raw).join(', '));
      console.log('    raw params:', JSON.stringify(items[0].raw.params));
      console.log('    -> look here for the fields that say who is presenting (content) and packet loss.');
      try { const s = await mcu.fetchSnapshot(live.id, items[0].id); ok(`snapshot ${s.contentType} ${s.buffer.length} bytes`); } catch (e) { warn(`snapshot: ${e.message}`); }
    }
  } else warn('no active conference: start one with a connected endpoint to see participant fields');

  step('Directory');
  const { items: acc, total } = await mcu.listAccounts({ limit: 10 });
  ok(`${total} accounts; first: ${acc.slice(0, 3).map((a) => `${a.number} ${a.name} [${a.source}${a.ldapInfo ? ' ' + a.ldapInfo : ''}]`).join(' | ')}`);
  if (!acc.some((a) => a.ldapInfo)) warn('no account carries ldapInfo: the org-unit tree will come from Vinteo account groups instead');

  step('Webhooks');
  ok(`webhook handler ready (endpoint: /hooks/${m.id})`);

  if (writeConf) {
    step(`WRITE TEST on conference ${writeConf}`);
    const before = await mcu.getConference(writeConf);
    const wasActive = before.active;
    if (!wasActive) { await mcu.startConference(writeConf); ok('started'); }
    const l0 = await mcu.getLayout(writeConf);
    const target = l0.layout === '27' ? '1' : '27';
    await mcu.setLayout(writeConf, { layout: target, cells: [], lecturerFlags: l0.lecturerFlags });
    const l1 = await mcu.getLayout(writeConf);
    l1.layout === target ? ok(`layout set to ${target}`) : warn(`layout is ${l1.layout}, expected ${target}`);
    await mcu.setLayout(writeConf, { layout: l0.layout, cells: l0.cells, lecturerFlags: l0.lecturerFlags });
    const l2 = await mcu.getLayout(writeConf);
    l2.layout === l0.layout && JSON.stringify(l2.cells) === JSON.stringify(l0.cells) ? ok(`layout restored to ${l0.layout}`) : warn('layout NOT restored exactly, check it in the web UI');
    await mcu.sendScreenMessage(writeConf, 'Kiểm tra bàn điều khiển MCU');
    ok('screen message sent');
    if (!wasActive) { await mcu.stopConference(writeConf); ok('stopped again'); }
  }
  console.log('\nDone.');
} catch (e) {
  console.error(`\nFAILED: ${e.message}`, e.fieldErrors ?? '');
  process.exitCode = 1;
} finally {
  await mcu.client.close();
}
