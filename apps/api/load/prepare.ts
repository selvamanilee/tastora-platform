import { execFileSync } from 'node:child_process';
import { loadRootEnvFile } from '@tastora/config';

/** Fills an empty database for the load test. */
loadRootEnvFile();
const url = process.env.LOAD_DATABASE_URL;
if (!url || !new URL(url).pathname.endsWith('_load')) {
  throw new Error('Set LOAD_DATABASE_URL to an empty database whose name ends in _load.');
}
const run = (command: string) =>
  execFileSync('pnpm', command.split(' '), {
    stdio: 'inherit',
    env: { ...process.env, DATABASE_URL: url },
  });
run('exec prisma migrate deploy');
run('db:seed');
run('exec prisma db execute --file load/data.sql');
