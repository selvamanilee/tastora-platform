import type { MessagingEnv } from '@tastora/config';
import type { PushPayload } from '@tastora/types';
import { generateRequestDetails } from 'web-push';
import { problemOf, request, SendError, type Sent } from './send-error';

export interface PushDevice {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export abstract class PushSender {
  abstract send(device: PushDevice, payload: PushPayload, lastsSeconds: number): Promise<Sent>;
}

/** Encrypts for one browser, and hands it to the service of that browser's maker. */
export class WebPushSender extends PushSender {
  constructor(private readonly keys: { publicKey: string; privateKey: string; subject: string }) {
    super();
  }

  async send({ endpoint, p256dh, auth }: PushDevice, payload: PushPayload, lastsSeconds: number) {
    let details: ReturnType<typeof generateRequestDetails>;
    try {
      details = generateRequestDetails(
        { endpoint, keys: { p256dh, auth } },
        JSON.stringify(payload),
        {
          vapidDetails: this.keys,
          TTL: Math.max(0, Math.floor(lastsSeconds)),
          urgency: 'high',
          contentEncoding: 'aes128gcm',
        },
      );
    } catch {
      throw new SendError('gone', 'This device’s keys can’t be used.');
    }
    const response = await request('The push service', endpoint, {
      method: 'POST',
      // The length comes from the body.
      headers: Object.entries(details.headers)
        .filter(([name]) => name !== 'Content-Length')
        .map(([name, value]) => [name, String(value)]),
      body: new Uint8Array(details.body!),
    });
    await response.body?.cancel();
    if (response.ok) return { providerId: response.headers.get('location') };
    if (response.status === 404 || response.status === 410) {
      throw new SendError('gone', 'This device doesn’t listen any more.');
    }
    throw new SendError(
      problemOf(response.status),
      `The push service refused it with status ${response.status}.`,
    );
  }
}

export const webPushFrom = (env: MessagingEnv) =>
  new WebPushSender({
    publicKey: env.WEB_PUSH_PUBLIC_KEY!,
    privateKey: env.WEB_PUSH_PRIVATE_KEY!,
    subject: env.WEB_PUSH_CONTACT!,
  });
