import { HttpStatus, Injectable } from '@nestjs/common';
import { RedisService } from '../cache/redis.service';
import { ApiException } from '../common/api-exception';

export interface Limit {
  key: string;
  max: number;
  windowSeconds: number;
}

/** Sets the expiry with the first count, so a crash cannot leave a counter that never resets. */
const COUNT = `
local count = redis.call('INCR', KEYS[1])
if count == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
return {count, redis.call('TTL', KEYS[1])}`;

/** Fixed-window counters in Redis, shared by every API process. */
@Injectable()
export class AttemptLimiter {
  constructor(private readonly redis: RedisService) {}

  /** Counts one attempt against each limit and throws if any is used up. */
  async consume(limits: Limit[]): Promise<void> {
    for (const limit of limits) {
      const [count, ttl] = (await this.redis.eval(
        COUNT,
        1,
        this.redisKey(limit),
        limit.windowSeconds,
      )) as [number, number];
      if (count > limit.max) throw tooMany(ttl);
    }
  }

  async reset(limits: Limit[]): Promise<void> {
    await this.redis.del(...limits.map((limit) => this.redisKey(limit)));
  }

  private redisKey(limit: Limit): string {
    return `limit:${limit.key}`;
  }
}

function tooMany(seconds: number): ApiException {
  const wait =
    seconds < 60
      ? `${seconds} ${seconds === 1 ? 'second' : 'seconds'}`
      : `${Math.ceil(seconds / 60)} ${seconds <= 60 ? 'minute' : 'minutes'}`;
  return new ApiException(
    HttpStatus.TOO_MANY_REQUESTS,
    'TOO_MANY_ATTEMPTS',
    `Too many attempts. Try again in ${wait}.`,
  );
}
