import { Inject, Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { Redis } from 'ioredis';
import { ENV, type Env } from '../config/config.module';

@Injectable()
export class RedisService extends Redis implements OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);

  constructor(@Inject(ENV) env: Env) {
    // Fail commands quickly during an outage instead of queueing them without limit.
    super(env.REDIS_URL, { maxRetriesPerRequest: 1, connectTimeout: 5_000 });
    this.on('error', (error) => this.logger.error(`Redis connection error: ${error.message}`));
  }

  onModuleDestroy(): void {
    this.disconnect();
  }
}
