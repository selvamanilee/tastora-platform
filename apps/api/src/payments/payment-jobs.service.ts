import { Inject, Injectable } from '@nestjs/common';
import { RedisService } from '../cache/redis.service';
import { dayInIndia } from '../common/india';
import { RepeatedJobs } from '../common/repeated-jobs';
import { ENV, type Env } from '../config/config.module';
import { PrismaService } from '../database/prisma.service';
import { lockOrder, OrderStatusService } from '../ordering/order-status.service';
import { LAPSE_AFTER_MS } from '../ordering/payment-window';
import { GatewaySyncService } from './gateway-sync.service';
import { GatewayRefusal, PaymentGateway } from './payment-gateway';
import { ReconciliationService } from './reconciliation.service';
import { RefundsService } from './refunds.service';

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
/** For each kind of work, in one round. */
const BATCH = 50;
/** Yesterday is compared after this hour in India, when late news has settled. */
const RECONCILE_FROM_HOUR = 3;

const ago = (ms: number) => new Date(Date.now() - ms);

/** Finishes what a lost webhook, a crash or an outage left open. */
@Injectable()
export class PaymentJobsService extends RepeatedJobs {
  constructor(
    @Inject(ENV) env: Env,
    redis: RedisService,
    private readonly prisma: PrismaService,
    private readonly gateway: PaymentGateway,
    private readonly sync: GatewaySyncService,
    private readonly refunds: RefundsService,
    private readonly reconciliation: ReconciliationService,
    private readonly orders: OrderStatusService,
  ) {
    super('payments', { env, redis });
  }

  protected steps() {
    return {
      'Unpaid orders': () => this.settleUnpaid(),
      'Refunds to send': () => this.sendRefunds(),
      'Refunds under way': () => this.checkRefunds(),
      Reconciliation: () => this.reconcileYesterday(),
    };
  }

  /** Asks Razorpay about orders that wait for payment, and lets go of those whose time is up. */
  private async settleUnpaid(): Promise<void> {
    const orders = await this.prisma.order.findMany({
      where: {
        status: 'awaiting_payment',
        OR: [
          { createdAt: { lt: ago(LAPSE_AFTER_MS) } },
          {
            payments: {
              some: {
                provider: 'razorpay',
                createdAt: { lt: ago(2 * MINUTE_MS) },
                OR: [{ checkedAt: null }, { checkedAt: { lt: ago(3 * MINUTE_MS) } }],
              },
            },
          },
        ],
      },
      include: { payments: { where: { provider: 'razorpay' } } },
      orderBy: { createdAt: 'asc' },
      take: BATCH,
    });
    for (const { id, createdAt, payments } of orders) {
      const [payment] = payments;
      try {
        if (payment?.providerOrderId) {
          await this.sync.order(payment.providerOrderId).catch((error: unknown) => {
            // The account in use does not know the order, for example after changing keys.
            if (!(error instanceof GatewayRefusal)) throw error;
          });
          await this.prisma.payment.update({
            where: { id: payment.id },
            data: { checkedAt: new Date() },
          });
        }
        // Not reached while Razorpay cannot be asked: the money may be there.
        if (createdAt < ago(LAPSE_AFTER_MS)) await this.lapse(id);
      } catch (error) {
        this.logger.error(`Order ${id} not settled: ${error}`);
      }
    }
  }

  private async lapse(id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await lockOrder(tx, id);
      const { status } = await tx.order.findUniqueOrThrow({ where: { id } });
      if (status !== 'awaiting_payment') return;
      await this.orders.move(tx, { orderId: id, to: 'payment_failed', actor: 'system' });
    });
  }

  private async sendRefunds(): Promise<void> {
    if (!this.gateway.isEnabled) return;
    const pending = await this.prisma.refund.findMany({
      where: { status: 'pending', updatedAt: { lt: ago(MINUTE_MS) } },
      orderBy: { updatedAt: 'asc' },
      take: BATCH,
    });
    for (const { id } of pending) await this.refunds.send(id);
  }

  private async checkRefunds(): Promise<void> {
    const slow = await this.prisma.refund.findMany({
      where: { status: 'processing', updatedAt: { lt: ago(6 * HOUR_MS) } },
      orderBy: { updatedAt: 'asc' },
      take: BATCH,
    });
    for (const { providerRefundId } of slow) {
      // Recording it also resets the clock.
      if (providerRefundId) await this.sync.refund(await this.gateway.getRefund(providerRefundId));
    }
  }

  private async reconcileYesterday(): Promise<void> {
    // A restart leaves a comparison unfinished.
    await this.prisma.reconciliationRun.updateMany({
      where: { status: 'running', createdAt: { lt: ago(HOUR_MS) } },
      data: { status: 'failed' },
    });
    if (!this.gateway.isEnabled) return;
    const day = dayInIndia(ago(24 * HOUR_MS));
    if (dayInIndia(ago(RECONCILE_FROM_HOUR * HOUR_MS)) === day) return;
    const done = await this.prisma.reconciliationRun.findFirst({
      where: {
        day: new Date(day),
        requestedById: null,
        // One that failed is tried again an hour later.
        OR: [{ status: { not: 'failed' } }, { createdAt: { gt: ago(HOUR_MS) } }],
      },
    });
    if (!done) await this.reconciliation.start(day, null);
  }
}
