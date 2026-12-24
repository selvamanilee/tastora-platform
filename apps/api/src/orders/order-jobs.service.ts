import { Inject, Injectable } from '@nestjs/common';
import { RedisService } from '../cache/redis.service';
import { RepeatedJobs } from '../common/repeated-jobs';
import { ENV, type Env } from '../config/config.module';
import { PrismaService } from '../database/prisma.service';
import { unansweredSince } from '../ordering/order-moves';
import { lockOrder, OrderStatusService } from '../ordering/order-status.service';
import { RefundsService } from '../payments/refunds.service';

const BATCH = 50;

@Injectable()
export class OrderJobsService extends RepeatedJobs {
  constructor(
    @Inject(ENV) env: Env,
    redis: RedisService,
    private readonly prisma: PrismaService,
    private readonly status: OrderStatusService,
    private readonly refunds: RefundsService,
  ) {
    super('orders', { env, redis });
  }

  protected steps() {
    return { 'Unanswered orders': () => this.dropUnanswered() };
  }

  private async dropUnanswered(): Promise<void> {
    const orders = await this.prisma.order.findMany({
      where: { status: 'placed', placedAt: { lt: unansweredSince() } },
      orderBy: { placedAt: 'asc' },
      take: BATCH,
      select: { id: true },
    });
    for (const { id } of orders) {
      const refunds = await this.prisma.$transaction(async (tx) => {
        await lockOrder(tx, id);
        const { status } = await tx.order.findUniqueOrThrow({ where: { id } });
        // Answered at the last moment.
        if (status !== 'placed') return [];
        return this.status.move(tx, {
          orderId: id,
          to: 'rejected',
          actor: 'system',
          reason: 'no_answer',
        });
      });
      for (const refund of refunds) await this.refunds.send(refund);
    }
  }
}
