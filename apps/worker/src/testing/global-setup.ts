import { execFileSync } from 'node:child_process';
import { Client } from 'pg';

/** Makes a database beside the one that the API's tests clear, which may run at the same time. */
export default async function globalSetup(): Promise<void> {
  const { TEST_DATABASE_URL } = process.env;
  if (!TEST_DATABASE_URL) throw new Error('Set TEST_DATABASE_URL. These tests delete data.');
  const url = new URL(TEST_DATABASE_URL);
  const name = `${url.pathname.slice(1)}_worker`;
  const client = new Client({ connectionString: TEST_DATABASE_URL });
  await client.connect();
  const { rowCount } = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [name]);
  if (!rowCount) await client.query(`CREATE DATABASE ${client.escapeIdentifier(name)}`);
  await client.end();
  url.pathname = name;
  process.env.WORKER_DATABASE_URL = url.href;
  execFileSync('pnpm', ['--filter', 'api', 'exec', 'prisma', 'migrate', 'deploy'], {
    env: { ...process.env, DATABASE_URL: url.href },
    stdio: ['ignore', 'ignore', 'inherit'],
  });
}
