import { Inject, Injectable, type OnModuleDestroy } from '@nestjs/common';
import { IN_MEMORY } from '@tastora/config';
import {
  MESSAGE_ATTEMPTS,
  MESSAGE_RETRY_MS,
  MESSAGES_QUEUE,
  SEND_MESSAGE_JOB,
  type SendMessageJob,
} from '@tastora/types';
import { Queue } from 'bullmq';
import { RedisService } from '../cache/redis.service';
import { RepeatedJobs } from '../common/repeated-jobs';
import { ENV, type Env } from '../config/config.module';
import { PrismaService } from '../database/prisma.service';

const EVERY_MS = 1000;
const MINUTE_MS = 60_000;
/** Longer than all tries together. A job that is still not done by then was lost with Redis. */
const LOST_AFTER_MS = 15 * MINUTE_MS;
const KEEP_MS = 90 * 24 * 60 * MINUTE_MS;
const BATCH = 500;

const ago = (ms: number) => new Date(Date.now() - ms);

/**
 * Hands messages to the worker. The database is what counts: a message is written down with its
 * notification, and stays there until the worker has recorded what became of it.
 */
@Injectable()
export class MessageQueueService extends RepeatedJobs implements OnModuleDestroy {
  /** Missing without Redis: there is no worker then, and messages stay where they are. */
  private readonly queue?: Queue<SendMessageJob>;

  constructor(
    @Inject(ENV) env: Env,
    redis: RedisService,
    private readonly prisma: PrismaService,
  ) {
    super('messages', { env, redis }, EVERY_MS);
    if (env.REDIS_URL === IN_MEMORY) return;
    this.queue = new Queue(MESSAGES_QUEUE, {
      connection: redis,
      defaultJobOptions: {
        attempts: MESSAGE_ATTEMPTS,
        backoff: { type: 'exponential', delay: MESSAGE_RETRY_MS },
        // The database keeps the outcome. A job that stayed would block sending it again.
        removeOnComplete: true,
        removeOnFail: true,
      },
    });
    this.queue.on('error', (error) => this.logger.error(`Queue: ${error.message}`));
  }

  protected steps() {
    return {
      'New messages': () => this.enqueue(),
      'Old messages': () => this.forget(),
    };
  }

  override async onModuleDestroy(): Promise<void> {
    await super.onModuleDestroy();
    await this.queue?.close();
  }

  private async enqueue(): Promise<void> {
    if (!this.queue) return;
    const waiting = await this.prisma.outgoingMessage.findMany({
      where: {
        status: { in: ['pending', 'sending'] },
        OR: [{ queuedAt: null }, { queuedAt: { lt: ago(LOST_AFTER_MS) } }],
      },
      select: { id: true },
      orderBy: { createdAt: 'asc' },
      take: BATCH,
    });
    if (waiting.length === 0) return;
    const ids = waiting.map(({ id }) => id);
    // The id of the job stops a second one while the first still waits, so this can run twice.
    await this.queue.addBulk(
      ids.map((id) => ({
        name: SEND_MESSAGE_JOB,
        data: { messageId: id },
        opts: { jobId: id },
      })),
    );
    await this.prisma.outgoingMessage.updateMany({
      where: { id: { in: ids } },
      data: { queuedAt: new Date() },
    });
  }

  private async forget(): Promise<void> {
    await this.prisma.outgoingMessage.deleteMany({ where: { createdAt: { lt: ago(KEEP_MS) } } });
  }
}
