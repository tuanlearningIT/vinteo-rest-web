// Khởi chạy Backend + Web Production (server/) trong 1 cửa sổ terminal duy nhất.
// Nhấn Ctrl+C để dừng gọn dịch vụ mà không để kẹt cổng.

import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const serverDir = join(rootDir, 'server');
const serverEntry = join(serverDir, 'dist', 'server', 'src', 'index.js');

if (!existsSync(serverEntry)) {
  console.error('[start-all] Chưa có bản build Backend (server/dist/...). Chạy "npm run build" trước.');
  process.exit(1);
}

const useColor = process.stdout.isTTY;
const paint = (code, text) => (useColor ? `\x1b[${code}m${text}\x1b[0m` : text);

let child = null;
let shuttingDown = false;

function pipeLines(stream, prefix, isErr = false) {
  if (!stream) return;
  let buf = '';
  stream.on('data', (chunk) => {
    buf += chunk.toString('utf8');
    const lines = buf.split(/\r?\n/);
    buf = lines.pop() ?? '';
    for (const line of lines) {
      if (!line) continue;
      (isErr ? console.error : console.log)(`${prefix} ${line}`);
    }
  });
  stream.on('end', () => {
    if (buf.trim()) (isErr ? console.error : console.log)(`${prefix} ${buf}`);
  });
}

function shutdown(exitCode = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log('\n[start-all] Đang dừng dịch vụ Vinteo Ops Console...');
  if (child && !child.killed && child.exitCode === null) {
    child.kill('SIGTERM');
  }
  const forceTimer = setTimeout(() => {
    if (child && child.exitCode === null && child.signalCode === null) {
      if (process.platform === 'win32' && child.pid) {
        spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], {
          stdio: 'ignore',
          windowsHide: true,
        });
      } else {
        child.kill('SIGKILL');
      }
    }
    process.exit(exitCode);
  }, 15000);
  forceTimer.unref();

  if (!child || child.exitCode !== null) {
    clearTimeout(forceTimer);
    process.exit(exitCode);
    return;
  }
  child.once('exit', () => {
    clearTimeout(forceTimer);
    process.exit(exitCode);
  });
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

const tag = paint('36', '[server  ]');
child = spawn(process.execPath, ['dist/server/src/index.js'], {
  cwd: serverDir,
  stdio: ['ignore', 'pipe', 'pipe'],
  windowsHide: true,
});

pipeLines(child.stdout, tag, false);
pipeLines(child.stderr, tag, true);

child.on('error', (err) => {
  console.error(`${tag} Không khởi chạy được tiến trình: ${err.message}`);
});

child.on('exit', (code, signal) => {
  if (shuttingDown) return;
  const reason = signal ? `signal ${signal}` : `mã ${code ?? 0}`;
  console.error(`${tag} Tiến trình đã dừng (${reason}).`);
  shutdown(code ?? 1);
});
