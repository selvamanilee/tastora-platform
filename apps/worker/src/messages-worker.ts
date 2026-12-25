import { type Email, isSendError, type Senders, type Sent } from '@tastora/messaging';
import {
  MESSAGE_ATTEMPTS,
  MESSAGES_QUEUE,
  type NotificationKind,
  SEND_MESSAGE_JOB,
  type SendMessageJob,
} from '@tastora/types';
import { Counter, metrics, reportError } from '@tastora/observability';
import { type Job, UnrecoverableError, Worker } from 'bullmq';
import { Redis } from 'ioredis';
import type { Pool } from 'pg';
import type { Logger } from 'pino';
import { type AppUrls, pathOf, toEmail } from './message-text';

/** How many are sent at once. Providers take longer to answer than we do to ask. */
const AT_ONCE = 10;

interface Message {
  channel: 'push' | 'email' | 'sms';
  expiresAt: Date;
  isRead: boolean;
  kind: NotificationKind | null;
  title: string | null;
  message: string;
  audience: 'customer' | 'partner' | 'delivery';
  orderId: string | null;
  ticketId: string | null;
  /** Where to send it. Null when the person has no such address, or does not want news there. */
  email: string | null;
  phone: string | null;
  device: { id: string; endpoint: string; p256dh: string; auth: string } | null;
}

/**
 * Takes the message for this try, unless it is finished. One that was `sending` already was left
 * by a worker that stopped in the middle.
 */
const TAKE = `
  UPDATE outgoing_messages m SET status = 'sending', attempts = m.attempts + 1
  FROM (SELECT id, status FROM outgoing_messages WHERE id = $1 FOR UPDATE) AS before
  WHERE m.id = before.id AND before.status IN ('pending', 'sending')
  RETURNING before.status = 'sending' AS "wasInterrupted"`;

/** Addresses are read now, not when the message was written: they may have changed since. */
const READ = `
  SELECT m.channel, m.expires_at AS "expiresAt", n.read_at IS NOT NULL AS "isRead", n.kind,
    n.title, n.message, n.audience, n.order_id AS "orderId", n.ticket_id AS "ticketId",
    CASE WHEN u.email_confirmed_at IS NOT NULL AND u.wants_email THEN u.email END AS email,
    CASE WHEN u.wants_sms THEN u.phone END AS phone,
    CASE WHEN s.id IS NOT NULL THEN json_build_object('id', d.id, 'endpoint', d.endpoint,
      'p256dh', d.p256dh, 'auth', d.auth) END AS device
  FROM outgoing_messages m
  JOIN notifications n ON n.id = m.notification_id
  JOIN users u ON u.id = n.user_id
  LEFT JOIN push_devices d ON d.id = m.device_id AND d.user_id = u.id
  LEFT JOIN sessions s ON s.id = d.session_id AND s.revoked_at IS NULL AND s.expires_at > now()
  WHERE m.id = $1`;

const FINISH = `
  UPDATE outgoing_messages SET status = $2, problem = $3, provider_id = $4, finished_at = now()
  WHERE id = $1`;
const WAIT = `UPDATE outgoing_messages SET status = 'pending', problem = $2 WHERE id = $1`;

/** A text cannot be taken back or recognised as a copy, so a second one is worse than none. */
const MAYBE_SENT = 'It may have been sent, so it wasn’t sent again.';

interface Setup {
  redisUrl: string;
  db: Pool;
  senders: Senders;
  appUrls: AppUrls;
  logger: Logger;
  /** For tests, which cannot wait for minutes. */
  backoff?: () => number;
}

const finished = new Counter({
  name: 'tastora_messages_finished_total',
  help: 'Messages by channel and what became of them',
  labelNames: ['channel', 'result'],
  registers: [metrics],
});

/** Sends notifications by push, email and text, and records what became of each. */
export async function startMessagesWorker(setup: Setup) {
  const { redisUrl, db, senders, appUrls, logger, backoff } = setup;
  const connection = new Redis(redisUrl, { maxRetriesPerRequest: null });
  connection.on('error', (error) => logger.error({ err: error }, 'Redis connection error'));

  /** Throws a SendError when it was not sent. A reason instead of a message says why not to. */
  async function send(id: string, row: Message, wasInterrupted: boolean): Promise<Sent | string> {
    const lastsSeconds = (row.expiresAt.getTime() - Date.now()) / 1000;
    if (lastsSeconds <= 0) return 'It was too late.';
    if (row.isRead) return 'The person had seen it in the app.';
    if (row.channel === 'sms') {
      if (!senders.sms) return 'Texts are switched off.';
      if (!row.phone) return 'The person doesn’t get texts any more.';
      if (wasInterrupted) return MAYBE_SENT;
      return senders.sms.send(row.phone, `Tastora: ${row.message}`, lastsSeconds);
    }
    const title = row.title ?? 'Tastora';
    if (row.channel === 'email') {
      if (!senders.email) return 'Emails are switched off.';
      if (!row.email) return 'The person doesn’t get emails any more.';
      const email: Email = { id, to: row.email, ...toEmail({ ...row, title }, appUrls) };
      return senders.email.send(email);
    }
    if (!senders.push) return 'Push messages are switched off.';
    if (!row.device) return 'The person signed out on that device.';
    // News about the same order takes the place of what came before.
    const tag = row.orderId ?? row.ticketId ?? id;
    const payload = { title, body: row.message, path: pathOf(row), tag };
    return senders.push.send(row.device, payload, lastsSeconds);
  }

  async function process(job: Job<SendMessageJob>): Promise<void> {
    if (job.name !== SEND_MESSAGE_JOB) throw new UnrecoverableError(`Unknown job: ${job.name}`);
    const { messageId: id } = job.data;
    const [taken] = (await db.query<{ wasInterrupted: boolean }>(TAKE, [id])).rows;
    // Finished by an earlier job, or deleted with its account.
    if (!taken) return;
    const row = (await db.query<Message>(READ, [id])).rows[0]!;
    const attempt = job.attemptsMade + 1;
    const finish = async (
      result: 'sent' | 'failed' | 'skipped',
      reason: string | null,
      sentAs: string | null = null,
    ) => {
      await db.query(FINISH, [id, result, reason, sentAs]);
      finished.inc({ channel: row.channel, result });
    };
    const log = logger.child({ messageId: id, channel: row.channel, kind: row.kind, attempt });
    try {
      const result = await send(id, row, taken.wasInterrupted);
      if (result === MAYBE_SENT) {
        await finish('failed', result);
        log.error('Message failed: the worker stopped while sending it');
      } else if (typeof result === 'string') {
        await finish('skipped', result);
        log.info({ reason: result }, 'Message skipped');
      } else {
        await finish('sent', null, result.providerId);
        log.info('Message sent');
      }
    } catch (error) {
      const problem = isSendError(error) ? error.problem : 'temporary';
      const reason = isSendError(error) ? error.message : 'Something went wrong at Tastora.';
      // Refusals and outages of providers are expected, and measured.
      if (!isSendError(error)) reportError(error, { messageId: id });
      if (problem === 'gone' && row.device) {
        await db.query('DELETE FROM push_devices WHERE id = $1', [row.device.id]);
        await finish('skipped', reason);
        log.info({ reason }, 'Message skipped');
        return;
      }
      const isOver =
        problem === 'permanent' ||
        (problem === 'unknown' && row.channel === 'sms') ||
        attempt >= (job.opts.attempts ?? MESSAGE_ATTEMPTS);
      if (isOver) {
        await finish('failed', reason);
        log.error({ err: error }, 'Message failed');
        throw new UnrecoverableError(reason);
      }
      await db.query(WAIT, [id, reason]);
      log.warn({ err: error }, 'Message not sent yet');
      throw error;
    }
  }

  const worker = new Worker<SendMessageJob>(MESSAGES_QUEUE, process, {
    connection,
    concurrency: AT_ONCE,
    settings: backoff && { backoffStrategy: backoff },
  });
  worker.on('error', (error) => logger.error({ err: error }, 'Worker error'));
  await worker.waitUntilReady();

  return {
    /** Lets running jobs finish, then releases the connections. */
    async stop() {
      await worker.close();
      connection.disconnect();
      senders.email?.close();
    },
  };
}
