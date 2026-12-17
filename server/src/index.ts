// Entry point: node dist/server/src/index.js [path/to/config.json]
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createApp } from './app.ts';
import type { ServerConfig } from './types/server.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
const serverDir = here.endsWith(path.join('dist', 'server', 'src'))
  ? path.resolve(here, '..', '..', '..')
  : path.resolve(here, '..');
const rootDir = path.resolve(serverDir, '..');

async function loadDotEnvFile(filePath: string): Promise<void> {
  try {
    const raw = (await readFile(filePath, 'utf8')).replace(/^\uFEFF/, '');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq <= 0) continue;
      const key = trimmed.slice(0, eq).trim();
      if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key) || process.env[key] !== undefined) continue;
      let val = trimmed.slice(eq + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      if (val !== '') process.env[key] = val;
    }
  } catch (e: any) {
    if (e?.code !== 'ENOENT') {
      console.warn(`[server] Không đọc được file môi trường ${filePath}: ${e?.message || e}`);
    }
  }
}

await loadDotEnvFile(path.join(rootDir, '.env'));
await loadDotEnvFile(path.join(serverDir, '.env'));

const cfgPath = path.resolve(process.argv[2] || process.env.CONSOLE_CONFIG || path.join(serverDir, 'config.json'));

let config: ServerConfig;
let mockMcu: { baseUrl: string; close: () => Promise<void> } | null = null;

try {
  config = JSON.parse((await readFile(cfgPath, 'utf8')).replace(/^\uFEFF/, '')) as ServerConfig;
} catch (e: any) {
  if (e?.code !== 'ENOENT') {
    console.error(
      `Không đọc được cấu hình ${cfgPath}: ${e.message}\nSao chép config.example.json thành config.json rồi điền thông tin MCU.`
    );
    process.exit(1);
  }
  const mockUrl = pathToFileURL(path.join(serverDir, 'test', 'mockVinteo.js')).href;
  const { startMockVinteo } = (await import(mockUrl)) as {
    startMockVinteo: (opts?: { extraEndpoints?: number }) => Promise<{ baseUrl: string; close: () => Promise<void> }>;
  };
  const simEndpoints = Math.max(0, Math.min(2000, Number(process.env.SIMULATOR_ENDPOINTS ?? 250) || 0));
  mockMcu = await startMockVinteo({ extraEndpoints: simEndpoints });
  console.warn(
    `[server] Không tìm thấy ${cfgPath} — khởi chạy chế độ mô phỏng Vinteo (${mockMcu.baseUrl}, ${simEndpoints + 8} điểm cầu).`
  );
  config = {
    port: Number(process.env.PORT || 3000),
    host: process.env.HOST || '0.0.0.0',
    store: { type: 'memory' },
    polling: { conferencesMs: 5000, participantsMs: 2000 },
    auth: { enabled: process.env.AUTH_ENABLED === 'true' },
    mcus: [
      {
        id: 'demo',
        name: 'Vinteo (mô phỏng)',
        baseUrl: mockMcu.baseUrl,
        username: 'admin',
        password: 'pw',
        webhookToken: 'demo',
        monitor: { displayName: 'Giám sát 01' },
      },
    ],
  };
}

if (process.env.PORT) config.port = Number(process.env.PORT);
if (!config.port) config.port = 3000;
if (process.env.HOST) config.host = process.env.HOST;
if (!config.host) config.host = '0.0.0.0';
if (process.env.TRUST_PROXY === 'true') config.trustProxy = true;
if (process.env.ALLOW_PRIVATE_WEBHOOK_HOSTS === 'true') config.allowPrivateWebhooks = true;

for (const m of config.mcus || []) {
  const k = `VINTEO_${m.id.toUpperCase().replace(/\W/g, '_')}`;
  if (process.env[`${k}_PASSWORD`]) m.password = process.env[`${k}_PASSWORD`];
  if (process.env[`${k}_APIKEY`]) m.apiKey = process.env[`${k}_APIKEY`];
}

config.webRoot = config.webRoot
  ? path.resolve(path.dirname(cfgPath), config.webRoot)
  : path.resolve(serverDir, '..', 'web', 'dist');

const app = await createApp(config);
const addr = await app.start(config.port, config.host);
const host = typeof addr === 'object' && addr ? (addr.address === '0.0.0.0' ? 'localhost' : addr.address) : 'localhost';
const port = typeof addr === 'object' && addr ? addr.port : config.port ?? 3000;
console.log(
  `MCU console: http://${host}:${port}  (store: ${app.store.kind}, MCU: ${[...app.hub.mcus.keys()].join(', ') || 'none'})`
);

let shuttingDown = false;
for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, async () => {
    if (shuttingDown) return;
    shuttingDown = true;
    const forceExit = setTimeout(() => process.exit(1), 10_000);
    forceExit.unref?.();
    try {
      await app.stop();
      if (mockMcu) await mockMcu.close();
    } finally {
      clearTimeout(forceExit);
      process.exit(0);
    }
  });
}
