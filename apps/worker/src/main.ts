import './instrument';
import { parseWorkerEnv } from '@tastora/config';
import { createSenders } from '@tastora/messaging';
import { flushErrors, startMetricsServer } from '@tastora/observability';
import { Redis } from 'ioredis';
import { Pool } from 'pg';
import { pino } from 'pino';
import { startMessagesWorker } from './messages-worker';
import { startSystemWorker } from './system-worker';

async function main(): Promise<void> {
  const env = parseWorkerEnv(process.env);
  const logger = pino({ level: env.LOG_LEVEL, base: { service: 'worker' } });

  const system = await startSystemWorker(env.REDIS_URL, logger);
  const db = new Pool({ connectionString: env.DATABASE_URL, max: 10 });
  // An idle connection that breaks would end the process. The next query opens a new one.
  db.on('error', (error) => logger.error({ err: error }, 'Database connection error'));
  const redis = new Redis(env.REDIS_URL, { maxRetriesPerRequest: 1 });
  redis.on('error', (error) => logger.error({ err: error }, 'Redis connection error'));
  const messages = await startMessagesWorker({
    redisUrl: env.REDIS_URL,
    db,
    senders: createSenders(env, async (channel, to, text) => {
      logger.info(`${channel} to ${to}: ${text}`);
      // Lets end-to-end tests read it. Apart from codes, which the API sends.
      await redis.set(`dev:news:${channel}:${to}`, text, 'EX', 300);
    }),
    appUrls: {
      customer: env.CUSTOMER_APP_URL,
      partner: env.PARTNER_APP_URL,
      delivery: env.DELIVERY_APP_URL,
    },
    logger,
  });
  const metricsServer = await startMetricsServer(env.METRICS_PORT);
  logger.info('Worker started');

  let stopping = false;
  const shutdown = async (signal: string) => {
    if (stopping) return;
    stopping = true;
    logger.info({ signal }, 'Worker stopping');
    await Promise.all([system.stop(), messages.stop()]);
    await db.end();
    redis.disconnect();
    metricsServer?.close();
    await flushErrors();
    process.exit(0);
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
