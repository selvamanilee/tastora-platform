import { Global, Logger, Module } from '@nestjs/common';
import { createSenders, type Senders } from '@tastora/messaging';
import { RedisService } from '../cache/redis.service';
import { ENV, type Env } from '../config/config.module';

/** For one-time codes, which someone is waiting for. The worker sends everything else. */
export const SENDERS = Symbol('SENDERS');

@Global()
@Module({
  providers: [
    {
      provide: SENDERS,
      inject: [ENV, RedisService],
      useFactory: (env: Env, redis: RedisService): Senders => {
        const logger = new Logger('Messages');
        return createSenders(env, async (channel, to, text) => {
          logger.log(`${channel} to ${to}: ${text}`);
          // Lets end-to-end tests read the code.
          await redis.set(`dev:${channel}:${to}`, text, 'EX', 300);
        });
      },
    },
  ],
  exports: [SENDERS],
})
export class MessagingModule {}
