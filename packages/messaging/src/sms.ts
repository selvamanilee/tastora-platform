import type { MessagingEnv } from '@tastora/config';
import { problemOf, request, SendError, type Sent } from './send-error';

export abstract class SmsSender {
  /** `lastsSeconds` is how long the text is still worth delivering. */
  abstract send(phone: string, text: string, lastsSeconds: number): Promise<Sent>;
}

const API = 'https://api.twilio.com';
const LONGEST_WAIT_SECONDS = 36_000;
const SHORTEST_WAIT_SECONDS = 6;

/** Letters outside the basic SMS alphabet more than double what a text costs. */
const toBasic = (text: string) =>
  text.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replaceAll('₹', 'Rs ');

export class TwilioSmsSender extends SmsSender {
  constructor(
    private readonly account: { sid: string; token: string; from: string },
    private readonly api = API,
  ) {
    super();
  }

  async send(phone: string, text: string, lastsSeconds: number): Promise<Sent> {
    const { sid, token, from } = this.account;
    const waits = Math.min(
      Math.max(Math.floor(lastsSeconds), SHORTEST_WAIT_SECONDS),
      LONGEST_WAIT_SECONDS,
    );
    const response = await request(
      'Twilio',
      `${this.api}/2010-04-01/Accounts/${sid}/Messages.json`,
      {
        method: 'POST',
        headers: { authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString('base64')}` },
        body: new URLSearchParams({
          To: phone,
          Body: toBasic(text),
          ValidityPeriod: String(waits),
          [/^MG\w{32}$/.test(from) ? 'MessagingServiceSid' : 'From']: from,
        }),
      },
    );
    const body = (await response.json().catch(() => ({}))) as { sid?: string; code?: number };
    if (response.ok) return { providerId: body.sid ?? null };
    // Not Twilio's own words: they can repeat the phone number.
    const code = body.code ? `error ${body.code}` : `status ${response.status}`;
    throw new SendError(problemOf(response.status), `Twilio refused it with ${code}.`);
  }
}

export function twilioFrom(env: MessagingEnv): TwilioSmsSender {
  return new TwilioSmsSender({
    sid: env.TWILIO_ACCOUNT_SID!,
    token: env.TWILIO_AUTH_TOKEN!,
    from: env.TWILIO_FROM!,
  });
}
