import { createHmac, randomInt, randomUUID } from 'node:crypto';
import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import type { Senders } from '@tastora/messaging';
import type { OtpSent } from '@tastora/types';
import { RedisService } from '../cache/redis.service';
import { ApiException } from '../common/api-exception';
import { ENV, type Env } from '../config/config.module';
import { SENDERS } from '../messaging/messaging.module';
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
  private readonly logger = new Logger(OtpService.name);

  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly redis: RedisService,
    @Inject(SENDERS) private readonly senders: Senders,
    private readonly limiter: AttemptLimiter,
  ) {}

  async send(phone: string, ip: string): Promise<OtpSent> {
    const { sms } = this.senders;
    if (!sms) {
      throw unavailable('We can’t send text messages right now. Use your email and password.');
    }
    await this.limiter.consume([
      { key: `otp-resend:${phone}`, max: 1, windowSeconds: RESEND_AFTER_SECONDS },
      { key: `otp-ip:${ip}`, max: 20, windowSeconds: HOUR_SECONDS },
      { key: `otp-phone:${phone}`, max: 5, windowSeconds: HOUR_SECONDS },
    ]);
    return this.deliver(phone, (code) => sms.send(phone, textWith(code), CODE_LIFETIME_SECONDS));
  }

  /** Proves that an address belongs to the person who is signed in. */
  async sendByEmail(userId: string, email: string): Promise<OtpSent> {
    const sender = this.senders.email;
    if (!sender) throw unavailable('We can’t send emails right now. Try again later.');
    await this.limiter.consume([
      { key: `otp-resend:${email}`, max: 1, windowSeconds: RESEND_AFTER_SECONDS },
      { key: `otp-user:${userId}`, max: 10, windowSeconds: HOUR_SECONDS },
      { key: `otp-email:${email}`, max: 5, windowSeconds: HOUR_SECONDS },
    ]);
    return this.deliver(emailSubject(userId, email), (code) =>
      sender.send({
        id: randomUUID(),
        to: email,
        subject: 'Confirm your email address',
        text: textWith(code),
        html: `<p>${textWith(code)}</p>`,
      }),
    );
  }

  verifyEmail(userId: string, email: string, code: string): Promise<void> {
    return this.verify(emailSubject(userId, email), code);
  }

  private async deliver(
    subject: string,
    send: (code: string) => Promise<unknown>,
  ): Promise<OtpSent> {
    const code = randomInt(1_000_000).toString().padStart(6, '0');
    const key = codeKey(subject);
    await this.redis
      .multi()
      .del(key)
      .hset(key, { digest: this.digest(subject, code) })
      .expire(key, CODE_LIFETIME_SECONDS)
      .exec();
    try {
      await send(code);
    } catch (error) {
      this.logger.warn(`A code was not sent: ${error}`);
      throw unavailable('We couldn’t send your code. Check the address, and try again soon.');
    }
    return { expiresInSeconds: CODE_LIFETIME_SECONDS, resendAfterSeconds: RESEND_AFTER_SECONDS };
  }

  /** Uses up the code that was sent to a phone. Throws unless it is correct. */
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

const textWith = (code: string) =>
  `${code} is your Tastora code. It works for 5 minutes. Never share it with anyone.`;
const emailSubject = (userId: string, email: string) => `${userId}:${email}`;
const unavailable = (message: string) =>
  new ApiException(HttpStatus.SERVICE_UNAVAILABLE, 'CODE_NOT_SENT', message);

const codeKey = (phone: string) => `otp:${phone}`;
