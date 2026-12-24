import { SYSTEM_QUEUE, WORKER_HEARTBEAT_KEY, WORKER_HEARTBEAT_TTL_MS } from '@tastora/types';
import { QueueEvents } from 'bullmq';
import { Redis } from 'ioredis';
import { pino } from 'pino';
import { startSystemWorker } from './system-worker';

const redisUrl = process.env.TEST_REDIS_URL;
if (!redisUrl) throw new Error('Set TEST_REDIS_URL. These tests delete data.');

describe('system worker', () => {
  let redis: Redis;
  let system: Awaited<ReturnType<typeof startSystemWorker>>;

  beforeAll(async () => {
    redis = new Redis(redisUrl);
    await redis.del(WORKER_HEARTBEAT_KEY);
    system = await startSystemWorker(redisUrl, pino({ level: 'silent' }));
  });

  afterAll(async () => {
    await system.queue.obliterate({ force: true });
    await system.stop();
    redis.disconnect();
  });

  it('writes a heartbeat that expires if the worker stops', async () => {
    const deadline = Date.now() + 4_000;
    while (!(await redis.exists(WORKER_HEARTBEAT_KEY)) && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    const ttl = await redis.pttl(WORKER_HEARTBEAT_KEY);
    expect(ttl).toBeGreaterThan(0);
    expect(ttl).toBeLessThanOrEqual(WORKER_HEARTBEAT_TTL_MS);
  });

  it('fails a job it does not recognise instead of dropping it', async () => {
    const events = new QueueEvents(SYSTEM_QUEUE, { connection: { url: redisUrl } });
    await events.waitUntilReady();
    const job = await system.queue.add('mystery', {});
    await expect(job.waitUntilFinished(events, 4_000)).rejects.toThrow('Unknown system job');
    await events.close();
  });
});
