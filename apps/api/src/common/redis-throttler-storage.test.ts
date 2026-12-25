import { Logger } from '@nestjs/common';
import type { RedisService } from '../cache/redis.service';
import { RedisThrottlerStorage } from './redis-throttler-storage';

it('lets requests through, and says so, while Redis is away', async () => {
  const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
  const redis = { eval: () => Promise.reject(new Error('away')) } as unknown as RedisService;
  const record = await new RedisThrottlerStorage(redis).increment('key', 60_000, 10, 0, 'default');
  expect(record).toMatchObject({ totalHits: 0, isBlocked: false });
  expect(warn).toHaveBeenCalledWith('Requests are not being counted: Error: away');
});
