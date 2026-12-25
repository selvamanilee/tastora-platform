import type { Server } from 'node:http';
import {
  Inject,
  Injectable,
  Logger,
  Module,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { Gauge, metrics, startMetricsServer } from '@tastora/observability';
import { ENV, type Env } from '../config/config.module';
import { PrismaService } from '../database/prisma.service';
import { HealthModule } from '../health/health.module';
import { HealthService } from '../health/health.service';

interface Business {
  messagesWaiting: number;
  ordersWaiting: number;
  refundsFailed: number;
  paymentsUnmatched: number;
}

/** What alerts look at. Counted when Prometheus asks, about four times a minute. */
@Injectable()
export class PlatformMetrics implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(PlatformMetrics.name);
  private server?: Server;

  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly prisma: PrismaService,
    private readonly health: HealthService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (this.env.METRICS_PORT === undefined) return;
    this.register();
    this.server = await startMetricsServer(this.env.METRICS_PORT);
  }

  onModuleDestroy(): void {
    this.server?.close();
  }

  private register(): void {
    const gauge = (name: string, help: string, labelNames: string[] = []) =>
      new Gauge({ name: `tastora_${name}`, help, labelNames, registers: [metrics] });
    const waiting = gauge('messages_waiting_seconds', 'Age of the oldest message not sent yet');
    const orders = gauge('orders_waiting_seconds', 'Age of the oldest order no kitchen answered');
    const refunds = gauge('refunds_failed', 'Refunds that need a person');
    const unmatched = gauge('payments_unmatched', 'Differences with Razorpay found yesterday');
    const services = new Gauge({
      name: 'tastora_service_up',
      help: 'Whether the API reaches the database, the cache and the worker',
      labelNames: ['service'],
      registers: [metrics],
      collect: async () => {
        const { services: states } = await this.health.check();
        for (const [service, state] of Object.entries(states)) {
          services.set({ service }, state === 'up' ? 1 : 0);
        }
        const gauges = [waiting, orders, refunds, unmatched];
        try {
          const now = await this.count();
          waiting.set(now.messagesWaiting);
          orders.set(now.ordersWaiting);
          refunds.set(now.refundsFailed);
          unmatched.set(now.paymentsUnmatched);
        } catch (error) {
          // No number is better than an old one that looks fine.
          gauges.forEach((each) => each.remove());
          this.logger.warn(`Nothing counted: ${error}`);
        }
      },
    });
  }

  async count(): Promise<Business> {
    const [row] = await this.prisma.$queryRaw<Business[]>`
      SELECT
        (SELECT coalesce(extract(epoch FROM now() - min(created_at)), 0)::float8
         FROM outgoing_messages WHERE status IN ('pending', 'sending')) AS "messagesWaiting",
        (SELECT coalesce(extract(epoch FROM now() - min(placed_at)), 0)::float8
         FROM orders WHERE status = 'placed') AS "ordersWaiting",
        (SELECT count(*)::int FROM refunds WHERE status = 'failed') AS "refundsFailed",
        (SELECT count(*)::int FROM reconciliation_issues i
         WHERE NOT i.is_fixed AND i.run_id =
           (SELECT id FROM reconciliation_runs ORDER BY day DESC, created_at DESC LIMIT 1)
        ) AS "paymentsUnmatched"`;
    return row!;
  }
}

@Module({ imports: [HealthModule], providers: [PlatformMetrics] })
export class MetricsModule {}
