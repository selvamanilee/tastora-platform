import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { RedisService } from '../cache/redis.service';
import { ENV, type Env } from '../config/config.module';
import { PrismaService } from '../database/prisma.service';
import { LAPSE_AFTER_MS } from '../ordering/payment-window';
import { GatewaySyncService } from './gateway-sync.service';
import { lockOrder } from './ledger.service';
import { GatewayRefusal, PaymentGateway } from './payment-gateway';
import { dayInIndia, ReconciliationService } from './reconciliation.service';
import { RefundsService } from './refunds.service';

const EVERY_MS = 60_000;
const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
/** For each kind of work, in one round. */
const BATCH = 50;
/** Yesterday is compared after this hour in India, when late news has settled. */
const RECONCILE_FROM_HOUR = 3;

const ago = (ms: number) => new Date(Date.now() - ms);

/**
 * Finishes what a lost webhook, a crash or an outage left open. It runs inside the API, not the
 * worker, because it needs the same payment code and database. Every step is safe to run twice, so
 * the lock only saves work when there are several APIs.
 */
@Injectable()
export class PaymentJobsService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(PaymentJobsService.name);
  private timer?: NodeJS.Timeout;
  private running?: Promise<void>;

  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly gateway: PaymentGateway,
    private readonly sync: GatewaySyncService,
    private readonly refunds: RefundsService,
    private readonly reconciliation: ReconciliationService,
  ) {}

  onApplicationBootstrap(): void {
    // Tests call run() when they need it.
    if (this.env.NODE_ENV === 'test') return;
    this.timer = setInterval(() => {
      this.running ??= this.tick().finally(() => {
        this.running = undefined;
      });
    }, EVERY_MS);
  }

  async onModuleDestroy(): Promise<void> {
    clearInterval(this.timer);
    await this.running;
  }

  private async tick(): Promise<void> {
    try {
      const isMine = await this.redis.set('payments:jobs', '1', 'PX', EVERY_MS - 5_000, 'NX');
      if (isMine) await this.run();
    } catch (error) {
      this.logger.error(`Payment jobs did not start: ${error}`);
    }
  }

  async run(): Promise<void> {
    const steps = {
      'unpaid orders': () => this.settleUnpaid(),
      'refunds to send': () => this.sendRefunds(),
      'refunds under way': () => this.checkRefunds(),
      reconciliation: () => this.reconcileYesterday(),
    };
    for (const [name, step] of Object.entries(steps)) {
      try {
        await step();
      } catch (error) {
        this.logger.error(`Payment jobs, ${name}: ${error}`);
      }
    }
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
      const { count } = await tx.order.updateMany({
        where: { id, status: 'awaiting_payment' },
        data: { status: 'payment_failed' },
      });
      if (count) {
        await tx.payment.updateMany({ where: { orderId: id }, data: { status: 'cancelled' } });
      }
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
