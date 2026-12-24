import {
  HEARTBEAT_JOB,
  SYSTEM_QUEUE,
  WORKER_HEARTBEAT_INTERVAL_MS,
  WORKER_HEARTBEAT_KEY,
  WORKER_HEARTBEAT_TTL_MS,
} from '@tastora/types';
import { Queue, Worker } from 'bullmq';
import { Redis } from 'ioredis';
import type { Logger } from 'pino';

/**
 * Runs platform housekeeping jobs. The heartbeat goes through the queue, rather than a timer,
 * so it only stays fresh while jobs are really being scheduled and processed.
 */
export async function startSystemWorker(redisUrl: string, logger: Logger) {
  // BullMQ's blocking commands require maxRetriesPerRequest: null.
  const connection = new Redis(redisUrl, { maxRetriesPerRequest: null });
  connection.on('error', (error) => logger.error({ err: error }, 'Redis connection error'));

  const queue = new Queue(SYSTEM_QUEUE, {
    connection,
    defaultJobOptions: { removeOnComplete: 10, removeOnFail: 100 },
  });
  const worker = new Worker(
    SYSTEM_QUEUE,
    async (job) => {
      if (job.name !== HEARTBEAT_JOB) throw new Error(`Unknown system job: ${job.name}`);
      await connection.set(
        WORKER_HEARTBEAT_KEY,
        new Date().toISOString(),
        'PX',
        WORKER_HEARTBEAT_TTL_MS,
      );
    },
    { connection },
  );
  queue.on('error', (error) => logger.error({ err: error }, 'Queue error'));
  worker.on('error', (error) => logger.error({ err: error }, 'Worker error'));
  worker.on('failed', (job, error) =>
    logger.error({ err: error, jobId: job?.id, jobName: job?.name }, 'Job failed'),
  );

  await queue.upsertJobScheduler(
    HEARTBEAT_JOB,
    { every: WORKER_HEARTBEAT_INTERVAL_MS },
    { name: HEARTBEAT_JOB },
  );

  return {
    queue,
    /** Lets the running job finish, then releases the connection. */
    async stop() {
      await worker.close();
      await queue.close();
      connection.disconnect();
    },
  };
}
