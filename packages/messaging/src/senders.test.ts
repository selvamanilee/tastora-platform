import { createDecipheriv, createECDH, hkdfSync, randomBytes } from 'node:crypto';
import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo, Server } from 'node:net';
import { SMTPServer } from 'smtp-server';
import { generateVAPIDKeys } from 'web-push';
import { SmtpEmailSender, TwilioSmsSender, WebPushSender } from './index';

const closing: (() => unknown)[] = [];
afterEach(async () => {
  for (const close of closing.splice(0)) await close();
});

const listen = (server: Server) =>
  new Promise<number>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve((server.address() as AddressInfo).port));
  });

/** A provider that gives the same answer to everything and remembers what it was asked. */
async function provider(status: number, answer: object | 'nothing' = {}) {
  const seen: { request: IncomingMessage; body: Buffer }[] = [];
  const server = createServer(async (request, response) => {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(chunk as Buffer);
    seen.push({ request, body: Buffer.concat(chunks) });
    if (answer === 'nothing') return request.socket.destroy();
    response.writeHead(status, { 'content-type': 'application/json' });
    response.end(JSON.stringify(answer));
  });
  const url = `http://127.0.0.1:${await listen(server)}`;
  closing.push(() => server.close());
  return { url, seen };
}

describe('Twilio', () => {
  const account = { sid: 'AC1', token: 'secret', from: '+15550001111' };

  it('sends what its API expects, in the basic alphabet', async () => {
    const { url, seen } = await provider(201, { sid: 'SM9' });
    const sent = await new TwilioSmsSender(account, url).send(
      '+919876543210',
      '₹35, it’s here',
      60,
    );
    expect(sent).toEqual({ providerId: 'SM9' });
    const [{ request, body }] = seen as [(typeof seen)[0]];
    expect(request.url).toBe('/2010-04-01/Accounts/AC1/Messages.json');
    expect(request.headers.authorization).toBe(`Basic ${btoa('AC1:secret')}`);
    expect(Object.fromEntries(new URLSearchParams(body.toString()))).toEqual({
      To: '+919876543210',
      From: '+15550001111',
      Body: "Rs 35, it's here",
      ValidityPeriod: '60',
    });
  });

  it('names a messaging service as such', async () => {
    const { url, seen } = await provider(201);
    const from = `MG${'0'.repeat(32)}`;
    await new TwilioSmsSender({ ...account, from }, url).send('+919876543210', 'Hi', 1);
    const form = new URLSearchParams(seen[0]!.body.toString());
    expect([form.get('MessagingServiceSid'), form.get('From')]).toEqual([from, null]);
    expect(form.get('ValidityPeriod')).toBe('6');
  });

  it.each([
    [400, 'permanent'],
    [401, 'permanent'],
    [429, 'temporary'],
    [503, 'temporary'],
  ])('takes %i as %s, and keeps the number out of the reason', async (status, problem) => {
    const { url } = await provider(status, { code: 21211, message: 'Bad +919876543210' });
    const sending = new TwilioSmsSender(account, url).send('+919876543210', 'Hi', 60);
    await expect(sending).rejects.toMatchObject({
      problem,
      message: 'Twilio refused it with error 21211.',
    });
  });

  it('knows a lost answer from a connection that never was', async () => {
    const { url } = await provider(200, 'nothing');
    const send = (api: string) => new TwilioSmsSender(account, api).send('+919876543210', 'Hi', 60);
    await expect(send(url)).rejects.toMatchObject({ problem: 'unknown' });
    const closed = createServer();
    const port = await listen(closed);
    await new Promise((resolve) => closed.close(resolve));
    await expect(send(`http://127.0.0.1:${port}`)).rejects.toMatchObject({ problem: 'temporary' });
  });
});

describe('SMTP', () => {
  const email = { id: 'm1', to: 'a@example.com', subject: 'Hi', text: 'Text', html: '<p>Html</p>' };

  async function mailbox(refuse?: number) {
    const mails: string[] = [];
    const server = new SMTPServer({
      authOptional: true,
      disabledCommands: ['STARTTLS'],
      onRcptTo: (_, __, done) =>
        done(refuse ? Object.assign(new Error('No'), { responseCode: refuse }) : null),
      onData(stream, _, done) {
        const chunks: Buffer[] = [];
        stream.on('data', (chunk: Buffer) => chunks.push(chunk));
        stream.on('end', () => {
          mails.push(Buffer.concat(chunks).toString());
          done();
        });
      },
    });
    server.on('error', () => {});
    const port = await listen(server.server as unknown as Server);
    closing.push(() => new Promise<void>((resolve) => server.close(() => resolve())));
    const sender = new SmtpEmailSender(`smtp://127.0.0.1:${port}`, 'Tastora <news@tastora.test>');
    closing.push(() => sender.close());
    return { mails, sender };
  }

  it('delivers text and HTML under an id that stays the same', async () => {
    const { mails, sender } = await mailbox();
    await expect(sender.send(email)).resolves.toEqual({ providerId: '<m1@tastora.test>' });
    expect(mails[0]).toContain('From: Tastora <news@tastora.test>');
    expect(mails[0]).toContain('Message-ID: <m1@tastora.test>');
    expect(mails[0]).toContain('Text');
    expect(mails[0]).toContain('<p>Html</p>');
  });

  it.each([
    [550, 'permanent'],
    [451, 'temporary'],
  ])('takes %i as %s', async (code, problem) => {
    const { sender } = await mailbox(code);
    await expect(sender.send(email)).rejects.toMatchObject({ problem });
  });
});

describe('web push', () => {
  const vapid = { ...generateVAPIDKeys(), subject: 'mailto:tech@tastora.test' };
  const payload = { title: 'Hi', body: 'Your order is ready', path: '/orders/1', tag: '1' };

  function browser(endpoint: string) {
    const ecdh = createECDH('prime256v1');
    const auth = randomBytes(16);
    ecdh.generateKeys();
    return {
      device: {
        endpoint,
        p256dh: ecdh.getPublicKey('base64url'),
        auth: auth.toString('base64url'),
      },
      /** RFC 8291, as a browser does it. */
      read(body: Buffer) {
        const salt = body.subarray(0, 16);
        const keyLength = body[20]!;
        const theirs = body.subarray(21, 21 + keyLength);
        const text = body.subarray(21 + keyLength);
        const derive = (secret: Buffer, from: Buffer, info: Buffer, size: number) =>
          Buffer.from(hkdfSync('sha256', secret, from, info, size));
        const info = Buffer.concat([Buffer.from('WebPush: info\0'), ecdh.getPublicKey(), theirs]);
        const secret = derive(ecdh.computeSecret(theirs), auth, info, 32);
        const key = derive(secret, salt, Buffer.from('Content-Encoding: aes128gcm\0'), 16);
        const nonce = derive(secret, salt, Buffer.from('Content-Encoding: nonce\0'), 12);
        const decipher = createDecipheriv('aes-128-gcm', key, nonce);
        decipher.setAuthTag(text.subarray(-16));
        const plain = Buffer.concat([decipher.update(text.subarray(0, -16)), decipher.final()]);
        // The last byte marks the end of the message.
        return JSON.parse(plain.subarray(0, plain.lastIndexOf(2)).toString());
      },
    };
  }

  it('can be read by the browser it is for, and says who sent it', async () => {
    const { url, seen } = await provider(201);
    const { device, read } = browser(`${url}/push/1`);
    await new WebPushSender(vapid).send(device, payload, 40);
    const [{ request, body }] = seen as [(typeof seen)[0]];
    expect(read(body)).toEqual(payload);
    expect(body.toString('latin1')).not.toContain('order');
    expect(request.headers).toMatchObject({ ttl: '40', urgency: 'high' });
    expect(request.headers.authorization).toContain(vapid.publicKey);
  });

  it.each([
    [410, 'gone'],
    [404, 'gone'],
    [429, 'temporary'],
    [403, 'permanent'],
  ])('takes %i as %s', async (status, problem) => {
    const { url } = await provider(status);
    const { device } = browser(url);
    await expect(new WebPushSender(vapid).send(device, payload, 40)).rejects.toMatchObject({
      problem,
    });
  });
});
