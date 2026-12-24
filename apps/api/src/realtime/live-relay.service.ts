import { Inject, Injectable } from '@nestjs/common';
import type { LiveEventName } from '@tastora/types';
import { RedisService } from '../cache/redis.service';
import { RepeatedJobs } from '../common/repeated-jobs';
import { ENV, type Env } from '../config/config.module';
import { PrismaService } from '../database/prisma.service';
import type { NotificationAudience } from '../generated/prisma/client';
import { RealtimeGateway } from './realtime.gateway';

const EVERY_MS = 500;
const BATCH = 200;
const FORGET_AFTER_MS = 60_000;

interface Row {
  id: bigint;
  name: LiveEventName;
  userId: string;
  audience: NotificationAudience;
  orderId: string | null;
  createdAt: Date;
}

/**
 * Sends the announcements that LiveEventsService wrote down. One that is sent as the API stops can
 * be sent again, with the same id.
 */
@Injectable()
export class LiveRelay extends RepeatedJobs {
  constructor(
    @Inject(ENV) env: Env,
    redis: RedisService,
    private readonly prisma: PrismaService,
    private readonly gateway: RealtimeGateway,
  ) {
    super('live', { env, redis }, EVERY_MS);
  }

  protected steps() {
    return { 'Live events': () => this.send() };
  }

  private async send(): Promise<void> {
    while ((await this.sendBatch()) === BATCH);
  }

  private sendBatch(): Promise<number> {
    return this.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<Row[]>`
        SELECT id, name, user_id AS "userId", audience, order_id AS "orderId",
          created_at AS "createdAt"
        FROM live_events ORDER BY id LIMIT ${BATCH} FOR UPDATE SKIP LOCKED`;
      if (rows.length === 0) return 0;
      const oldest = Date.now() - FORGET_AFTER_MS;
      for (const { id, name, orderId, createdAt, ...listener } of rows) {
        // After an outage. Pages have long since asked for themselves.
        if (createdAt.getTime() < oldest) continue;
        this.gateway.announce(listener, name, {
          id: String(id),
          orderId,
          at: createdAt.toISOString(),
        });
      }
      await tx.liveEvent.deleteMany({ where: { id: { in: rows.map(({ id }) => id) } } });
      return rows.length;
    });
  }
}
