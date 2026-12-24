import { Logger } from '@nestjs/common';
import type { RedisService } from '../cache/redis.service';
import type { PrismaService } from '../database/prisma.service';
import { HealthService } from './health.service';

const never = () => new Promise<never>(() => undefined);

function build({
  query = async (): Promise<unknown> => [1],
  ping = async (): Promise<string> => 'PONG',
  exists = async (): Promise<number> => 1,
} = {}) {
  const prisma = { $queryRaw: query } as unknown as PrismaService;
  const redis = { ping, exists } as unknown as RedisService;
  return new HealthService(prisma, redis);
}

describe('HealthService', () => {
  beforeAll(() => Logger.overrideLogger(false));
  afterEach(() => jest.useRealTimers());

  it('is ok when everything answers', async () => {
    await expect(build().check()).resolves.toMatchObject({
      status: 'ok',
      services: { database: 'up', cache: 'up', worker: 'up' },
    });
  });

  it('is degraded, not down, when only the worker is missing', async () => {
    const result = await build({ exists: async () => 0 }).check();
    expect(result).toMatchObject({ status: 'degraded', services: { worker: 'down' } });
  });

  it('is down when the database refuses the connection', async () => {
    const result = await build({ query: () => Promise.reject(new Error('refused')) }).check();
    expect(result).toMatchObject({ status: 'down', services: { database: 'down', cache: 'up' } });
  });

  it('gives up on a service that never answers', async () => {
    jest.useFakeTimers();
    const pending = build({ ping: never }).check();
    await jest.advanceTimersByTimeAsync(2_000);
    await expect(pending).resolves.toMatchObject({ status: 'down', services: { cache: 'down' } });
  });
});
