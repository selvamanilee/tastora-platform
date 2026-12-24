import type { MessagingEnv } from '@tastora/config';
import type { Channel } from '@tastora/types';
import { type Email, EmailSender, SmtpEmailSender } from './email';
import { type PushSender, webPushFrom } from './push';
import { type Sent, SendError } from './send-error';
import { SmsSender, twilioFrom } from './sms';

export { type Email, EmailSender, SmtpEmailSender } from './email';
export { type PushDevice, PushSender, WebPushSender } from './push';
export { SendError, type SendProblem, type Sent } from './send-error';
export { SmsSender, TwilioSmsSender } from './sms';

/** Null for what is switched off. */
export interface Senders {
  sms: SmsSender | null;
  email: EmailSender | null;
  push: PushSender | null;
}

/** Keeps what `console` providers were given: in the log, and wherever tests look for it. */
export type Recorder = (channel: 'sms' | 'email', to: string, text: string) => Promise<void>;

class ConsoleSmsSender extends SmsSender {
  constructor(private readonly record: Recorder) {
    super();
  }
  async send(phone: string, text: string): Promise<Sent> {
    await this.record('sms', phone, text);
    return { providerId: null };
  }
}

class ConsoleEmailSender extends EmailSender {
  constructor(private readonly record: Recorder) {
    super();
  }
  async send({ to, subject, text }: Email): Promise<Sent> {
    await this.record('email', to, `${subject}\n\n${text}`);
    return { providerId: null };
  }
}

/** The environment check refuses `console` in production. */
export function createSenders(env: MessagingEnv, record: Recorder): Senders {
  return {
    sms: {
      disabled: () => null,
      console: () => new ConsoleSmsSender(record),
      twilio: () => twilioFrom(env),
    }[env.SMS_PROVIDER](),
    email: {
      disabled: () => null,
      console: () => new ConsoleEmailSender(record),
      smtp: () => new SmtpEmailSender(env.SMTP_URL!, env.EMAIL_FROM!),
    }[env.EMAIL_PROVIDER](),
    push: env.WEB_PUSH_PUBLIC_KEY ? webPushFrom(env) : null,
  };
}

export const channelsIn = (env: MessagingEnv): Channel[] => [
  ...(env.WEB_PUSH_PUBLIC_KEY ? (['push'] as const) : []),
  ...(env.EMAIL_PROVIDER !== 'disabled' ? (['email'] as const) : []),
  ...(env.SMS_PROVIDER !== 'disabled' ? (['sms'] as const) : []),
];

export const isSendError = (error: unknown): error is SendError => error instanceof SendError;
