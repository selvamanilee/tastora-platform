import { Injectable, Logger } from '@nestjs/common';
import type { ThrottlerStorage } from '@nestjs/throttler';
import { RedisService } from '../cache/redis.service';

/** Counts a request, and starts a block when there are too many. All at once, for every API. */
const COUNT = `
local blocked = redis.call('PTTL', KEYS[2])
if blocked > 0 then return {tonumber(ARGV[2]) + 1, blocked, 1, blocked} end
local hits = redis.call('INCR', KEYS[1])
if hits == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
local left = redis.call('PTTL', KEYS[1])
if hits <= tonumber(ARGV[2]) then return {hits, left, 0, 0} end
local block = tonumber(ARGV[3])
redis.call('SET', KEYS[2], '1', 'PX', block)
redis.call('DEL', KEYS[1])
return {hits, left, 1, block}`;

type ThrottlerStorageRecord = Awaited<ReturnType<ThrottlerStorage['increment']>>;

/** Shares rate limits between the API's processes. */
@Injectable()
export class RedisThrottlerStorage implements ThrottlerStorage {
  private readonly logger = new Logger(RedisThrottlerStorage.name);

  constructor(private readonly redis: RedisService) {}

  async increment(
    key: string,
    ttl: number,
    limit: number,
    blockDuration: number,
    name: string,
  ): Promise<ThrottlerStorageRecord> {
    const seconds = (ms: number) => Math.ceil(ms / 1000);
    const counter = `throttle:${name}:${key}`;
    try {
      const [totalHits, left, isBlocked, blockLeft] = (await this.redis.eval(
        COUNT,
        2,
        counter,
        `${counter}:blocked`,
        ttl,
        limit,
        blockDuration || ttl,
      )) as [number, number, number, number];
      return {
        totalHits,
        timeToExpire: seconds(left),
        isBlocked: isBlocked === 1,
        timeToBlockExpire: seconds(blockLeft),
      };
    } catch (error) {
      // Serving without a limit for a moment beats serving nobody. Guesses at codes and passwords
      // are counted by AttemptLimiter, which refuses instead.
      this.logger.warn(`Requests are not being counted: ${error}`);
      return { totalHits: 0, timeToExpire: 0, isBlocked: false, timeToBlockExpire: 0 };
    }
  }
}
