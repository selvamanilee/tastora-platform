import { randomUUID } from 'node:crypto';
import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import type { CreatePaymentInput, VerifyPaymentInput } from '@tastora/schemas';
import type { CurrentUser, Order, Payment, PaymentStart } from '@tastora/types';
import { ApiException } from '../common/api-exception';
import { isUniqueViolation } from '../database/errors';
import { PrismaService } from '../database/prisma.service';
import type { Order as OrderRow, Prisma } from '../generated/prisma/client';
import { isStopped } from '../ordering/order-moves';
import { lockOrder, OrderStatusService } from '../ordering/order-status.service';
import { attemptParts, OrderViewsService, toAttempt } from '../ordering/order-views.service';
import { PaymentMethodsService } from '../ordering/payment-methods.service';
import { payBy } from '../ordering/payment-window';
import { notFound } from '../restaurants/restaurant-access.service';
import { GatewaySyncService } from './gateway-sync.service';
import { keepOnly } from './ledger.service';
import { PaymentGateway, paymentsUnavailable } from './payment-gateway';

const conflict = (code: string, message: string) =>
  new ApiException(HttpStatus.CONFLICT, code, message);

/** A customer paying for their own order. */
@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly gateway: PaymentGateway,
    private readonly sync: GatewaySyncService,
    private readonly methods: PaymentMethodsService,
    private readonly views: OrderViewsService,
    private readonly orders: OrderStatusService,
  ) {}

  /** Can be repeated: an order that is already placed is simply returned. */
  async create(user: CurrentUser, input: CreatePaymentInput): Promise<PaymentStart> {
    const { orderId, provider } = input;
    const started = await this.prisma.order.findFirst({
      where: { id: orderId, customerId: user.id },
      select: { payments: { where: { provider: 'razorpay' }, select: { providerOrderId: true } } },
    });
    if (!started) throw notFound('Order');
    // An earlier try may have worked without anyone hearing of it.
    const earlier = started.payments[0]?.providerOrderId;
    if (earlier) {
      await this.sync
        .order(earlier)
        .catch((error: unknown) => this.logger.warn(`Order ${orderId} not checked: ${error}`));
    }
    const checkout =
      provider === 'cash'
        ? await this.payInCash(user.id, orderId)
        : await this.payOnline(user, orderId);
    return { order: await this.views.get(user.id, orderId), checkout };
  }

  private async payInCash(userId: string, orderId: string): Promise<null> {
    return this.prisma.$transaction(async (tx) => {
      const order = await this.lockPayable(tx, orderId);
      if (!order) return null;
      const problem = await this.methods.cashProblem(tx, order);
      if (problem) throw conflict('CASH_UNAVAILABLE', problem);
      await tx.payment.create({
        data: { orderId, provider: 'cash', amountPaise: order.totalPaise },
      });
      await keepOnly(tx, orderId, 'cash');
      await this.orders.move(tx, { orderId, to: 'placed', actor: 'customer', actorId: userId });
      return null;
    });
  }

  private async payOnline(user: CurrentUser, orderId: string): Promise<PaymentStart['checkout']> {
    const order = await this.prisma.$transaction((tx) => this.lockPayable(tx, orderId));
    if (!order) return null;
    if (!this.methods.canPayOnline(order.totalPaise)) {
      throw conflict('ONLINE_UNAVAILABLE', 'This order can’t be paid online.');
    }
    return {
      ...this.gateway.checkout,
      providerOrderId: await this.providerOrder(order),
      amountPaise: order.totalPaise,
      prefill: { name: order.contactName, email: user.email, phone: order.contactPhone },
    };
  }

  /** One order at Razorpay for each of ours, however often the customer tries. */
  private async providerOrder({ id: orderId, totalPaise }: OrderRow): Promise<string> {
    const where = { orderId_provider: { orderId, provider: 'razorpay' as const } };
    const existing = await this.prisma.payment.findUnique({ where });
    if (existing?.providerOrderId) return existing.providerOrderId;

    const id = randomUUID();
    let providerOrderId: string;
    try {
      providerOrderId = await this.gateway.createOrder({ receipt: id, amountPaise: totalPaise });
    } catch (error) {
      this.logger.error(`No Razorpay order for ${orderId}: ${error}`);
      throw paymentsUnavailable();
    }
    try {
      await this.prisma.payment.create({
        data: { id, orderId, provider: 'razorpay', amountPaise: totalPaise, providerOrderId },
      });
      return providerOrderId;
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      // Another request was faster. Nobody will ever see the order made here, so it cannot be paid.
      const { providerOrderId: theirs } = await this.prisma.payment.findUniqueOrThrow({ where });
      return theirs!;
    }
  }

  /** Null when the order is already placed. */
  private async lockPayable(tx: Prisma.TransactionClient, id: string): Promise<OrderRow | null> {
    await lockOrder(tx, id);
    const order = await tx.order.findUniqueOrThrow({ where: { id } });
    if (order.status === 'cancelled') {
      throw conflict('ORDER_LAPSED', 'This order was cancelled. Please order again.');
    }
    if (order.status !== 'awaiting_payment' && !isStopped(order.status)) return null;
    if (order.status !== 'awaiting_payment' || payBy(order.createdAt) <= new Date()) {
      throw conflict(
        'ORDER_LAPSED',
        'The time to pay for this order has passed. Please order again.',
      );
    }
    const isConfirming = await tx.paymentAttempt.findFirst({
      where: { status: 'authorized', payment: { orderId: id } },
    });
    if (isConfirming) {
      throw conflict(
        'PAYMENT_CONFIRMING',
        'Your payment is still being confirmed. Wait a moment before paying again.',
      );
    }
    return order;
  }

  /**
   * Checks what the browser says about a payment. The signature proves that the payment belongs to
   * the order; whether the money came is asked of Razorpay.
   */
  async verify(userId: string, input: VerifyPaymentInput): Promise<Order> {
    const payment = await this.prisma.payment.findFirst({
      where: { providerOrderId: input.providerOrderId, order: { customerId: userId } },
    });
    if (!payment?.providerOrderId) throw notFound('Payment');
    if (
      !this.gateway.isCheckoutSigned(
        payment.providerOrderId,
        input.providerPaymentId,
        input.signature,
      )
    ) {
      throw new ApiException(
        HttpStatus.BAD_REQUEST,
        'PAYMENT_NOT_VERIFIED',
        'We couldn’t confirm this payment. If money left your account, it will be matched to your order or returned.',
      );
    }
    try {
      await this.sync.payment(await this.gateway.getPayment(input.providerPaymentId));
    } catch (error) {
      this.logger.error(`Payment ${input.providerPaymentId} not checked: ${error}`);
      throw paymentsUnavailable();
    }
    return this.views.get(userId, payment.orderId);
  }

  async get(userId: string, id: string): Promise<Payment> {
    const row = await this.prisma.payment.findFirst({
      where: { id, order: { customerId: userId } },
      include: attemptParts,
    });
    if (!row) throw notFound('Payment');
    return {
      id: row.id,
      orderId: row.orderId,
      provider: row.provider,
      status: row.status,
      amountPaise: row.amountPaise,
      createdAt: row.createdAt.toISOString(),
      paidAt: row.paidAt?.toISOString() ?? null,
      attempts: row.attempts.map(toAttempt),
    };
  }
}
