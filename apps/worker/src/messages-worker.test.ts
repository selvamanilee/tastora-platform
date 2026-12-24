import { randomInt, randomUUID } from 'node:crypto';
import { type Email, SendError, type SendProblem } from '@tastora/messaging';
import { MESSAGES_QUEUE, type PushPayload, SEND_MESSAGE_JOB } from '@tastora/types';
import { Queue } from 'bullmq';
import { Pool } from 'pg';
import { pino } from 'pino';
import { startMessagesWorker } from './messages-worker';

const redisUrl = process.env.TEST_REDIS_URL;
if (!redisUrl) throw new Error('Set TEST_REDIS_URL. These tests delete data.');

type Channel = 'push' | 'email' | 'sms';

/** Providers that fail as often as they are told to. */
const failures: SendProblem[] = [];
const sent: { channel: Channel; to: string; body: string | Email | PushPayload }[] = [];
const deliver = async (channel: Channel, to: string, body: string | Email | PushPayload) => {
  const problem = failures.shift();
  if (problem) throw new SendError(problem, `It was ${problem}.`);
  sent.push({ channel, to, body });
  return { providerId: `${channel}-1` };
};
const senders = {
  sms: { send: (phone: string, text: string) => deliver('sms', phone, text) },
  email: { send: (email: Email) => deliver('email', email.to, email), close: () => {} },
  push: {
    send: (device: { endpoint: string }, payload: PushPayload) =>
      deliver('push', device.endpoint, payload),
  },
};

describe('messages worker', () => {
  const db = new Pool({ connectionString: process.env.WORKER_DATABASE_URL });
  let queue: Queue;
  let worker: Awaited<ReturnType<typeof startMessagesWorker>>;
  const log: Record<string, unknown>[] = [];

  beforeAll(async () => {
    queue = new Queue(MESSAGES_QUEUE, { connection: { url: redisUrl } });
    await queue.obliterate({ force: true });
    worker = await startMessagesWorker({
      redisUrl,
      db,
      senders,
      appUrls: {
        customer: 'https://tastora.test',
        partner: 'https://partner.tastora.test',
        delivery: 'https://delivery.tastora.test',
      },
      logger: pino({ level: 'info' }, { write: (line: string) => log.push(JSON.parse(line)) }),
    });
  });
  beforeEach(async () => {
    failures.length = sent.length = log.length = 0;
    await db.query('DELETE FROM users');
  });
  afterAll(async () => {
    await queue.obliterate({ force: true });
    await queue.close();
    await worker.stop();
    await db.end();
  });

  /** A message to someone who can be reached in every way. */
  async function message(
    channel: Channel,
    {
      status = 'pending',
      expiresIn = 60,
      read = false,
      words = 'Paradise accepted your order.',
    } = {},
  ) {
    const one = async (sql: string, values: unknown[]): Promise<string> =>
      (await db.query<{ id: string }>(`${sql} RETURNING id`, values)).rows[0]!.id;
    const email = `${randomUUID()}@example.com`;
    const phone = `+9198${randomInt(10_000_000, 100_000_000)}`;
    const user = await one(
      `INSERT INTO users (email, email_confirmed_at, phone, updated_at)
       VALUES ($1, now(), $2, now())`,
      [email, phone],
    );
    const session = await one(
      `INSERT INTO sessions (user_id, app, expires_at)
       VALUES ($1, 'customer', now() + interval '1 day')`,
      [user],
    );
    const device = await one(
      `INSERT INTO push_devices (user_id, session_id, endpoint, p256dh, auth)
       VALUES ($1, $2, $3, 'key', 'auth')`,
      [user, session, `https://push.test/${user}`],
    );
    const ticket = await one(
      `INSERT INTO support_tickets (user_id, audience, topic, subject)
       VALUES ($1, 'customer', 'other', 'Help')`,
      [user],
    );
    const notification = await one(
      `INSERT INTO notifications (user_id, audience, ticket_id, kind, title, message, read_at)
       VALUES ($1, 'customer', $2, 'support_answer', 'Hello <you>', $3, $4)`,
      [user, ticket, words, read ? new Date() : null],
    );
    const id = await one(
      `INSERT INTO outgoing_messages (notification_id, channel, device_id, status, expires_at)
       VALUES ($1, $2, $3, $4, now() + make_interval(secs => $5))`,
      [notification, channel, channel === 'push' ? device : null, status, expiresIn],
    );
    const row = async () =>
      (await db.query('SELECT * FROM outgoing_messages WHERE id = $1', [id])).rows[0];
    return { id, user, email, phone, session, device, ticket, row };
  }

  /** Queues it as the API does, only with less time between tries. */
  const enqueue = (id: string, attempts = 3) =>
    queue.add(
      SEND_MESSAGE_JOB,
      { messageId: id },
      {
        attempts,
        backoff: { type: 'fixed', delay: 10 },
        removeOnComplete: true,
        removeOnFail: true,
      },
    );
  async function finished({ row }: Awaited<ReturnType<typeof message>>) {
    for (let tries = 0; tries < 250; tries++) {
      const now = await row();
      if (now.finished_at) return now;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    throw new Error('It never finished');
  }
  async function send(one: Awaited<ReturnType<typeof message>>) {
    await enqueue(one.id);
    return finished(one);
  }

  it('sends each channel its own form, and records it', async () => {
    const [push, email, sms] = [
      await message('push'),
      await message('email'),
      await message('sms'),
    ];
    const rows = [await send(push), await send(email), await send(sms)];
    expect(rows.map(({ status, attempts, provider_id: id }) => [status, attempts, id])).toEqual([
      ['sent', 1, 'push-1'],
      ['sent', 1, 'email-1'],
      ['sent', 1, 'sms-1'],
    ]);
    expect(sent).toEqual([
      {
        channel: 'push',
        to: `https://push.test/${push.user}`,
        body: {
          title: 'Hello <you>',
          body: 'Paradise accepted your order.',
          path: `/support/${push.ticket}`,
          tag: push.ticket,
        },
      },
      {
        channel: 'email',
        to: email.email,
        body: {
          id: email.id,
          to: email.email,
          subject: 'Hello <you>',
          text: expect.stringContaining(`https://tastora.test/support/${email.ticket}`),
          html: expect.stringContaining('Hello &lt;you&gt;'),
        },
      },
      { channel: 'sms', to: sms.phone, body: 'Tastora: Paradise accepted your order.' },
    ]);
  });

  it('tries again after trouble that passes, and says so in the log', async () => {
    failures.push('temporary', 'temporary');
    const one = await message('email');
    expect(await send(one)).toMatchObject({ status: 'sent', attempts: 3, problem: null });
    expect(sent).toHaveLength(1);
    expect(log.map(({ msg, attempt, channel }) => [msg, attempt, channel])).toEqual([
      ['Message not sent yet', 1, 'email'],
      ['Message not sent yet', 2, 'email'],
      ['Message sent', 3, 'email'],
    ]);
    // Nobody can be recognised in the log.
    expect(JSON.stringify(log)).not.toContain(one.email);
  });

  it('gives up after the last try, and keeps the message for staff', async () => {
    failures.push('temporary', 'temporary', 'temporary');
    const one = await message('push');
    expect(await send(one)).toMatchObject({
      status: 'failed',
      attempts: 3,
      problem: 'It was temporary.',
    });
    // Staff ask for another try.
    await db.query(
      `UPDATE outgoing_messages SET status = 'pending', finished_at = NULL WHERE id = $1`,
      [one.id],
    );
    expect(await send(one)).toMatchObject({ status: 'sent', attempts: 4 });
  });

  it('does not repeat what was refused for good', async () => {
    failures.push('permanent');
    expect(await send(await message('sms'))).toMatchObject({ status: 'failed', attempts: 1 });
    expect(failures).toEqual([]);
    expect(sent).toEqual([]);
  });

  it('never sends a text twice when it may have arrived, but does send an email again', async () => {
    failures.push('unknown');
    expect(await send(await message('sms'))).toMatchObject({ status: 'failed', attempts: 1 });
    failures.push('unknown');
    expect(await send(await message('email'))).toMatchObject({ status: 'sent', attempts: 2 });
    // The same after a worker that stopped in the middle.
    expect(await send(await message('sms', { status: 'sending' }))).toMatchObject({
      status: 'failed',
      problem: expect.stringContaining('may have been sent'),
    });
    expect(await send(await message('push', { status: 'sending' }))).toMatchObject({
      status: 'sent',
    });
    expect(sent.map(({ channel }) => channel)).toEqual(['email', 'push']);
  });

  it('sends a message once, however often it is in the queue', async () => {
    const one = await message('sms');
    await Promise.all([1, 2, 3, 4, 5].map(() => enqueue(one.id)));
    await finished(one);
    const last = await message('email');
    await send(last);
    // The copies found it finished, or under way: then the outcome is unknown, never a second text.
    expect(sent.filter(({ channel }) => channel === 'sms').length).toBeLessThanOrEqual(1);
  });

  it('leaves out what nobody needs any more', async () => {
    expect(await send(await message('push', { expiresIn: -1 }))).toMatchObject({
      status: 'skipped',
      problem: 'It was too late.',
    });
    expect(await send(await message('sms', { read: true }))).toMatchObject({ status: 'skipped' });
    const signedOut = await message('push');
    await db.query('UPDATE sessions SET revoked_at = now() WHERE id = $1', [signedOut.session]);
    expect(await send(signedOut)).toMatchObject({ status: 'skipped' });
    const switchedOff = await message('email');
    await db.query('UPDATE users SET wants_email = false WHERE id = $1', [switchedOff.user]);
    expect(await send(switchedOff)).toMatchObject({ status: 'skipped' });
    expect(sent).toEqual([]);
  });

  it('forgets a browser that does not listen any more', async () => {
    failures.push('gone');
    const one = await message('push');
    expect(await send(one)).toMatchObject({ status: 'skipped', device_id: null });
    const { rowCount } = await db.query('SELECT 1 FROM push_devices WHERE id = $1', [one.device]);
    expect(rowCount).toBe(0);
  });
});
