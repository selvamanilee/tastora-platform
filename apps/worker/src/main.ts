import { loadRootEnvFile, parseWorkerEnv } from '@tastora/config';
import { pino } from 'pino';
import { startSystemWorker } from './system-worker';

async function main(): Promise<void> {
  loadRootEnvFile();
  const env = parseWorkerEnv(process.env);
  const logger = pino({ level: env.LOG_LEVEL, base: { service: 'worker' } });

  const system = await startSystemWorker(env.REDIS_URL, logger);
  logger.info('Worker started');

  let stopping = false;
  const shutdown = async (signal: string) => {
    if (stopping) return;
    stopping = true;
    logger.info({ signal }, 'Worker stopping');
    await system.stop();
    process.exit(0);
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
