// Runs the console against the built-in Vinteo simulator, for UI work without a real MCU.
//   node scripts/demo.js            -> http://localhost:8080
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startMockVinteo } from '../test/mockVinteo.js';
import { createApp } from '../dist/server/src/app.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT || 8080);
const mock = await startMockVinteo();
const app = await createApp({
  port,
  mcus: [{ id: 'demo', name: 'Vinteo (mô phỏng)', baseUrl: mock.baseUrl, username: 'admin', password: 'pw', webhookToken: 'demo', monitor: { displayName: 'Giám sát 01' } }],
  polling: { conferencesMs: 5000, participantsMs: 2000 },
  store: { type: 'memory' },
  webRoot: path.resolve(here, '..', '..', 'web', 'dist'),
});
const addr = await app.start(port, process.env.HOST || '127.0.0.1');
console.log(`Demo console: http://${addr.address}:${addr.port}  (Vinteo simulator at ${mock.baseUrl})`);
const stop = async () => { await app.stop(); await mock.close(); process.exit(0); };
process.on('SIGINT', stop); process.on('SIGTERM', stop);
