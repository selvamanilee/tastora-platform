import { Global, Logger, Module } from '@nestjs/common';
import { IN_MEMORY } from '@tastora/config';
import RedisMock from 'ioredis-mock';
import { ENV, type Env } from '../config/config.module';
import { RedisService } from './redis.service';

/**
 * Without Redis, one process keeps its limits, locks and tickets to itself, and forgets them when it
 * stops. That is enough to try Tastora, but not for real customers: limits on guessing passwords would
 * count for each process, not for all together.
 */
function createRedis(env: Env): RedisService {
  if (env.REDIS_URL !== IN_MEMORY) return new RedisService(env);
  new Logger('CacheModule').warn('Running without Redis. Do not do this with real customers.');
  return new RedisMock() as unknown as RedisService;
}

@Global()
@Module({
  providers: [{ provide: RedisService, inject: [ENV], useFactory: createRedis }],
  exports: [RedisService],
})
export class CacheModule {}
