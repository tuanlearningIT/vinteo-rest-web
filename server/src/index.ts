// Entry point: node dist/server/src/index.js [path/to/config.json]
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.ts';
import type { ServerConfig } from './types/server.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
const serverDir = here.endsWith(path.join('dist', 'server', 'src'))
  ? path.resolve(here, '..', '..', '..')
  : path.resolve(here, '..');

const cfgPath = path.resolve(process.argv[2] || process.env.CONSOLE_CONFIG || path.join(serverDir, 'config.json'));

let config: ServerConfig;
try {
  config = JSON.parse((await readFile(cfgPath, 'utf8')).replace(/^\uFEFF/, '')) as ServerConfig;
} catch (e: any) {
  console.error(
    `Không đọc được cấu hình ${cfgPath}: ${e.message}\nSao chép config.example.json thành config.json rồi điền thông tin MCU.`
  );
  process.exit(1);
}

for (const m of config.mcus || []) {
  const k = `VINTEO_${m.id.toUpperCase().replace(/\W/g, '_')}`;
  if (process.env[`${k}_PASSWORD`]) m.password = process.env[`${k}_PASSWORD`];
  if (process.env[`${k}_APIKEY`]) m.apiKey = process.env[`${k}_APIKEY`];
}

config.webRoot = config.webRoot
  ? path.resolve(path.dirname(cfgPath), config.webRoot)
  : path.resolve(serverDir, '..', 'web', 'dist');

const app = await createApp(config);
const addr = await app.start();
const host = typeof addr === 'object' && addr ? (addr.address === '0.0.0.0' ? 'localhost' : addr.address) : 'localhost';
const port = typeof addr === 'object' && addr ? addr.port : config.port ?? 8080;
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
    } finally {
      clearTimeout(forceExit);
      process.exit(0);
    }
  });
}
