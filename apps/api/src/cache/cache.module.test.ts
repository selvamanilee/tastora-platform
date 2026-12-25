import { randomUUID } from 'node:crypto';
import { Test } from '@nestjs/testing';
import { AttemptLimiter } from '../auth/attempt-limiter.service';
import { RedisThrottlerStorage } from '../common/redis-throttler-storage';
import { ENV } from '../config/config.module';
import { CacheModule } from './cache.module';
import { RedisService } from './redis.service';
import { Global, Module } from '@nestjs/common';

@Global()
@Module({ providers: [{ provide: ENV, useValue: { REDIS_URL: 'memory:' } }], exports: [ENV] })
class InMemoryConfig {}

describe('Without Redis', () => {
  let redis: RedisService;
  beforeAll(async () => {
    const app = await Test.createTestingModule({ imports: [InMemoryConfig, CacheModule] })
      .setLogger(false as never)
      .compile();
    redis = app.get(RedisService);
  });

  it('stops too many attempts', async () => {
    const limiter = new AttemptLimiter(redis);
    const limit = { key: randomUUID(), max: 2, windowSeconds: 60 };
    await limiter.consume([limit]);
    await limiter.consume([limit]);
    await expect(limiter.consume([limit])).rejects.toMatchObject({ status: 429 });
    await limiter.reset([limit]);
    await limiter.consume([limit]);
  });

  it('stops too many requests', async () => {
    const storage = new RedisThrottlerStorage(redis);
    const ask = () => storage.increment('someone', 60_000, 1, 60_000, 'default');
    expect(await ask()).toMatchObject({ totalHits: 1, isBlocked: false });
    expect(await ask()).toMatchObject({ isBlocked: true });
    expect(await ask()).toMatchObject({ isBlocked: true });
  });

  it('gives a lock to one, and a ticket once', async () => {
    expect(await redis.set('lock', '1', 'PX', 50, 'NX')).toBe('OK');
    expect(await redis.set('lock', '1', 'PX', 50, 'NX')).toBeNull();
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(await redis.set('lock', '1', 'PX', 50, 'NX')).toBe('OK');
    await redis.set('ticket', 'image/png', 'EX', 60);
    expect(await redis.getdel('ticket')).toBe('image/png');
    expect(await redis.getdel('ticket')).toBeNull();
  });
});
