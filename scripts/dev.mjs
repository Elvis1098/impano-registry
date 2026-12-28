import { spawn } from 'node:child_process';
const run = (cmd, args) => spawn(cmd, args, { stdio: 'inherit', shell: process.platform === 'win32' });
const kids = [
  run('node', ['--disable-warning=ExperimentalWarning', '--watch', '--import', 'tsx', 'server/node/main.ts']),
  run('npx', ['vite']),
];
const stop = () => {
  kids.forEach((k) => k.kill());
  process.exit();
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
kids.forEach((k) => k.on('exit', stop));
