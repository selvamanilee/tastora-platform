import { createHmac, randomInt } from 'node:crypto';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { OtpSent } from '@tastora/types';
import { RedisService } from '../cache/redis.service';
import { ApiException } from '../common/api-exception';
import { ENV, type Env } from '../config/config.module';
import { SmsSender } from '../sms/sms.module';
import { AttemptLimiter } from './attempt-limiter.service';

const CODE_LIFETIME_SECONDS = 5 * 60;
const RESEND_AFTER_SECONDS = 30;
const MAX_GUESSES = 5;
const HOUR_SECONDS = 60 * 60;

/**
 * Checks and counts a guess in one step, so parallel requests cannot get extra guesses.
 * Returns 1 for a match, 0 for a wrong code, -1 when there is no usable code.
 */
const CHECK_CODE = `
local stored = redis.call('HGET', KEYS[1], 'digest')
if not stored then return -1 end
if stored == ARGV[1] then
  redis.call('DEL', KEYS[1])
  return 1
end
if redis.call('HINCRBY', KEYS[1], 'guesses', 1) >= tonumber(ARGV[2]) then
  redis.call('DEL', KEYS[1])
  return -1
end
return 0`;

@Injectable()
export class OtpService {
  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly redis: RedisService,
    private readonly sms: SmsSender,
    private readonly limiter: AttemptLimiter,
  ) {}

  async send(phone: string, ip: string): Promise<OtpSent> {
    await this.limiter.consume([
      { key: `otp-resend:${phone}`, max: 1, windowSeconds: RESEND_AFTER_SECONDS },
      { key: `otp-ip:${ip}`, max: 20, windowSeconds: HOUR_SECONDS },
      { key: `otp-phone:${phone}`, max: 5, windowSeconds: HOUR_SECONDS },
    ]);

    const code = randomInt(1_000_000).toString().padStart(6, '0');
    const key = codeKey(phone);
    await this.redis
      .multi()
      .del(key)
      .hset(key, { digest: this.digest(phone, code) })
      .expire(key, CODE_LIFETIME_SECONDS)
      .exec();
    await this.sms.send(
      phone,
      `${code} is your Tastora code. It works for 5 minutes. Never share it with anyone.`,
    );
    return { expiresInSeconds: CODE_LIFETIME_SECONDS, resendAfterSeconds: RESEND_AFTER_SECONDS };
  }

  /** Uses up the code. Throws unless it is correct. */
  async verify(phone: string, code: string): Promise<void> {
    const result = await this.redis.eval(
      CHECK_CODE,
      1,
      codeKey(phone),
      this.digest(phone, code),
      MAX_GUESSES,
    );
    if (result === 1) return;
    throw result === 0
      ? new ApiException(
          HttpStatus.BAD_REQUEST,
          'OTP_INCORRECT',
          'That code isn’t right. Check the message and try again.',
        )
      : new ApiException(
          HttpStatus.BAD_REQUEST,
          'OTP_EXPIRED',
          'That code no longer works. Ask for a new one.',
        );
  }

  /** Keyed, because a plain hash of six digits is easily reversed. */
  private digest(phone: string, code: string): string {
    return createHmac('sha256', this.env.AUTH_SECRET).update(`otp:${phone}:${code}`).digest('hex');
  }
}

const codeKey = (phone: string) => `otp:${phone}`;
