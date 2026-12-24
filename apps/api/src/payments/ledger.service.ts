import { Injectable } from '@nestjs/common';
import type { AttemptStatus, PaymentProvider, RefundStatus } from '@tastora/types';
import { PrismaService } from '../database/prisma.service';
import type { Prisma } from '../generated/prisma/client';
import type { GatewayPayment, GatewayRefund } from './gateway-entities';

type Tx = Prisma.TransactionClient;

// News of one payment can arrive twice, late, or in the wrong order. A status only ever moves right.
const ATTEMPT_ORDER: readonly AttemptStatus[] = [
  'created',
  'failed',
  'authorized',
  'released',
  'captured',
];
const REFUND_ORDER: readonly RefundStatus[] = ['pending', 'processing', 'failed', 'processed'];
const furthest = <T>(order: readonly T[], a: T, b: T): T =>
  order.indexOf(a) >= order.indexOf(b) ? a : b;

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export type Recorded =
  | { kind: 'unknown' }
  /** `refundId` is a refund that has to be sent. */
  | { kind: 'recorded'; changed: boolean; amountPaise: number; refundId?: string };

/** Everything that changes payments does so while holding the row of their order. */
export const lockOrder = (tx: Tx, orderId: string) =>
  tx.$queryRaw`SELECT 1 FROM orders WHERE id = ${orderId}::uuid FOR UPDATE`;

/** Marks an order as placed, and gives up its other ways of paying. Needs the order's lock. */
export async function placeOrder(tx: Tx, orderId: string, provider: PaymentProvider) {
  await tx.order.update({ where: { id: orderId }, data: { status: 'placed' } });
  await tx.payment.updateMany({
    where: { orderId, provider: { not: provider } },
    data: { status: 'cancelled' },
  });
}

/** Writes down what Razorpay says. However often it says the same thing, it counts once. */
@Injectable()
export class LedgerService {
  constructor(private readonly prisma: PrismaService) {}

  async recordPayment(news: GatewayPayment): Promise<Recorded> {
    if (!news.orderId || news.amountPaise === 0) return { kind: 'unknown' };
    const known = await this.prisma.payment.findUnique({
      where: { providerOrderId: news.orderId },
      select: { id: true, orderId: true },
    });
    if (!known) return { kind: 'unknown' };

    return this.prisma.$transaction(async (tx) => {
      await lockOrder(tx, known.orderId);
      const where = { providerPaymentId: news.id };
      const before = await tx.paymentAttempt.findUnique({ where });
      const status = before ? furthest(ATTEMPT_ORDER, before.status, news.status) : news.status;
      const changed = status !== before?.status;
      if (before && !changed) {
        if (before.feePaise === null && news.feePaise !== null) {
          await tx.paymentAttempt.update({ where, data: { feePaise: news.feePaise } });
        }
        return { kind: 'recorded', changed, amountPaise: before.amountPaise };
      }
      const details = {
        status,
        method: news.method ?? before?.method,
        feePaise: news.feePaise ?? before?.feePaise,
        failureReason: news.failureReason,
      };
      const attempt = await tx.paymentAttempt.upsert({
        where,
        update: details,
        create: {
          ...where,
          ...details,
          paymentId: known.id,
          amountPaise: news.amountPaise,
          startedAt: news.createdAt,
        },
      });
      const refundId =
        status === 'captured' ? await this.useMoney(tx, known.id, attempt.id, news) : undefined;
      return { kind: 'recorded', changed, amountPaise: attempt.amountPaise, refundId };
    });
  }

  /** Pays for the order with money that has just come in, or sets it aside to go back. */
  private async useMoney(
    tx: Tx,
    paymentId: string,
    attemptId: string,
    { amountPaise, currency, refundedPaise }: GatewayPayment,
  ): Promise<string | undefined> {
    const payment = await tx.payment.findUniqueOrThrow({
      where: { id: paymentId },
      include: { order: true },
    });
    // Some may already have gone back, from Razorpay's dashboard.
    const left = amountPaise - refundedPaise;
    if (
      payment.order.status === 'awaiting_payment' &&
      amountPaise === payment.amountPaise &&
      currency === 'INR' &&
      left > 0
    ) {
      await tx.payment.update({
        where: { id: paymentId },
        data: { status: 'paid', paidAt: new Date() },
      });
      await placeOrder(tx, payment.orderId, payment.provider);
      return undefined;
    }
    if (left <= 0) return undefined;
    const refund = await tx.refund.create({
      data: { attemptId, amountPaise: left, reason: 'not_needed' },
    });
    return refund.id;
  }

  /** `unknown` also when its payment is not recorded as taken yet. */
  async recordRefund(news: GatewayRefund): Promise<Recorded> {
    const attempt = await this.prisma.paymentAttempt.findUnique({
      where: { providerPaymentId: news.paymentId },
      include: { payment: { select: { orderId: true } } },
    });
    if (attempt?.status !== 'captured' || news.amountPaise === 0) return { kind: 'unknown' };

    return this.prisma.$transaction(async (tx) => {
      await lockOrder(tx, attempt.payment.orderId);
      const receipt = news.receipt && UUID.test(news.receipt) ? news.receipt : undefined;
      const before = await tx.refund.findFirst({
        where: {
          attemptId: attempt.id,
          OR: [
            { providerRefundId: news.id },
            ...(receipt ? [{ id: receipt, providerRefundId: null }] : []),
          ],
        },
      });
      if (!before) {
        await tx.refund.create({
          data: {
            attemptId: attempt.id,
            providerRefundId: news.id,
            amountPaise: news.amountPaise,
            reason: 'provider',
            status: news.status,
            startedAt: news.createdAt,
          },
        });
        return { kind: 'recorded', changed: true, amountPaise: news.amountPaise };
      }
      // One that Razorpay has after all cannot have been turned down for good.
      const current = before.providerRefundId ? before.status : 'pending';
      const status = furthest(REFUND_ORDER, current, news.status);
      await tx.refund.update({
        where: { id: before.id },
        data: {
          status,
          providerRefundId: news.id,
          startedAt: news.createdAt,
          failureReason: status === 'failed' ? 'Razorpay could not complete this refund.' : null,
        },
      });
      return {
        kind: 'recorded',
        changed: status !== before.status,
        amountPaise: before.amountPaise,
      };
    });
  }
}
