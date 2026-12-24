import { Inject, Injectable } from '@nestjs/common';
import { formatPaise } from '@tastora/schemas';
import type { PaymentSettings } from '@tastora/types';
import { recordAudit } from '../common/audit';
import { ENV, type Env } from '../config/config.module';
import { PrismaService } from '../database/prisma.service';
import type { PaymentSettings as SettingsRow, Prisma } from '../generated/prisma/client';
import { STOPPED_STATUSES } from './order-moves';

/** The settings are one row, whose id is a number. The audit log needs a UUID. */
const AUDIT_ID = '00000000-0000-0000-0000-000000000001';
const ONLY_ROW = { id: 1 };
/** Razorpay's smallest payment. */
const MIN_ONLINE_PAISE = 100;

type Tx = Prisma.TransactionClient;

/** Decides which ways of paying an order can use. */
@Injectable()
export class PaymentMethodsService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  canPayOnline(totalPaise: number): boolean {
    return Boolean(this.env.RAZORPAY_KEY_ID) && totalPaise >= MIN_ONLINE_PAISE;
  }

  /** Why an order cannot be paid in cash, ready to show. Null when it can. */
  async cashProblem(
    tx: Tx,
    { customerId, totalPaise }: { customerId: string; totalPaise: number },
  ): Promise<string | null> {
    const { isCashEnabled, cashMaxPaise, cashAfterPaidOrders } = await this.getSettings(tx);
    if (!isCashEnabled) return 'Cash on delivery isn’t available right now.';
    if (totalPaise > cashMaxPaise) {
      return `Cash on delivery is for orders up to ${formatPaise(cashMaxPaise)}.`;
    }
    if (cashAfterPaidOrders > 0) {
      const paidOnline = await tx.payment.count({
        where: {
          provider: 'razorpay',
          status: 'paid',
          order: { customerId, status: { notIn: [...STOPPED_STATUSES] } },
        },
      });
      if (paidOnline < cashAfterPaidOrders) {
        const orders = cashAfterPaidOrders === 1 ? 'one order' : `${cashAfterPaidOrders} orders`;
        return `Cash on delivery opens up once you’ve paid for ${orders} online.`;
      }
    }
    return null;
  }

  async getSettings(tx: Tx = this.prisma): Promise<PaymentSettings> {
    return toSettings(await tx.paymentSettings.findUniqueOrThrow({ where: ONLY_ROW }));
  }

  /** Applies to orders that are not placed yet. */
  async updateSettings(actorId: string, input: PaymentSettings): Promise<PaymentSettings> {
    return this.prisma.$transaction(async (tx) => {
      const before = await this.getSettings(tx);
      const after = toSettings(await tx.paymentSettings.update({ where: ONLY_ROW, data: input }));
      await recordAudit(tx, {
        actorId,
        action: 'payment_settings.updated',
        entityType: 'payment_settings',
        entityId: AUDIT_ID,
        details: { before: { ...before }, after: { ...after } },
      });
      return after;
    });
  }
}

const toSettings = ({
  isCashEnabled,
  cashMaxPaise,
  cashAfterPaidOrders,
}: SettingsRow): PaymentSettings => ({ isCashEnabled, cashMaxPaise, cashAfterPaidOrders });
