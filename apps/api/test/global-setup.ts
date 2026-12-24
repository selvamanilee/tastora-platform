import { execFileSync } from 'node:child_process';
import { loadRootEnvFile } from '@tastora/config';

/** Points this process, and the test processes it starts, at the test services only. */
export default function globalSetup(): void {
  loadRootEnvFile();
  const { TEST_DATABASE_URL, TEST_REDIS_URL } = process.env;
  if (!TEST_DATABASE_URL || !TEST_REDIS_URL) {
    throw new Error('Set TEST_DATABASE_URL and TEST_REDIS_URL. These tests delete data.');
  }
  process.env.DATABASE_URL = TEST_DATABASE_URL;
  process.env.REDIS_URL = TEST_REDIS_URL;
  process.env.CORS_ORIGINS = 'http://localhost:3000';
  process.env.AUTH_SECRET = 'integration-tests-only-0123456789abcdef';
  process.env.LOG_LEVEL = 'silent';

  execFileSync('pnpm', ['exec', 'prisma', 'migrate', 'deploy'], { stdio: 'inherit' });
}
