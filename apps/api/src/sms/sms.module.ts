import { Global, HttpStatus, Logger, Module } from '@nestjs/common';
import { RedisService } from '../cache/redis.service';
import { ApiException } from '../common/api-exception';
import { ENV, type Env } from '../config/config.module';

/** Add a real provider by implementing this and naming it in SMS_PROVIDER. */
export abstract class SmsSender {
  abstract send(phone: string, message: string): Promise<void>;
}

class DisabledSmsSender extends SmsSender {
  async send(): Promise<void> {
    throw new ApiException(
      HttpStatus.SERVICE_UNAVAILABLE,
      'SMS_UNAVAILABLE',
      'We can’t send text messages right now. Use your email and password instead.',
    );
  }
}

/** Development only; the environment check refuses it in production. */
class ConsoleSmsSender extends SmsSender {
  private readonly logger = new Logger('SMS');

  constructor(private readonly redis: RedisService) {
    super();
  }

  async send(phone: string, message: string): Promise<void> {
    this.logger.log(`To ${phone}: ${message}`);
    // Lets end-to-end tests read the code.
    await this.redis.set(`dev:sms:${phone}`, message, 'EX', 300);
  }
}

@Global()
@Module({
  providers: [
    {
      provide: SmsSender,
      inject: [ENV, RedisService],
      useFactory: (env: Env, redis: RedisService) =>
        env.SMS_PROVIDER === 'console' ? new ConsoleSmsSender(redis) : new DisabledSmsSender(),
    },
  ],
  exports: [SmsSender],
})
export class SmsModule {}
