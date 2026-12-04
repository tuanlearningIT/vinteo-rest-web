import { spawn } from 'node:child_process';

const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const run = (name, args) => {
  const p = spawn(npm, args, { stdio: 'inherit', shell: process.platform === 'win32' });
  p.on('exit', (code) => {
    if (code && code !== 0) console.error(`[${name}] exited with code ${code}`);
  });
  return p;
};

const srv = run('server', ['--prefix', 'server', 'run', 'dev']);
const web = run('web', ['--prefix', 'web', 'run', 'dev']);

const stop = () => {
  srv.kill();
  web.kill();
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
