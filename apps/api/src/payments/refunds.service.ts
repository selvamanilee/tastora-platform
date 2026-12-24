import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { formatPaise, type RefundInput } from '@tastora/schemas';
import { ApiException } from '../common/api-exception';
import { recordAudit } from '../common/audit';
import { PrismaService } from '../database/prisma.service';
import { notFound } from '../restaurants/restaurant-access.service';
import { LedgerService, lockOrder } from './ledger.service';
import { GatewayRefusal, PaymentGateway } from './payment-gateway';

/** After this, look for a refund at Razorpay before sending it again. */
const FIRST_TRY_MS = 30_000;

const conflict = (code: string, message: string) =>
  new ApiException(HttpStatus.CONFLICT, code, message);

/** What can still be refunded. Refunds that failed gave their share back. */
export const refundable = (attempt: {
  status: string;
  amountPaise: number;
  refunds: { status: string; amountPaise: number }[];
}): number =>
  attempt.status === 'captured'
    ? attempt.refunds
        .filter(({ status }) => status !== 'failed')
        .reduce((left, refund) => left - refund.amountPaise, attempt.amountPaise)
    : 0;

@Injectable()
export class RefundsService {
  private readonly logger = new Logger(RefundsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly gateway: PaymentGateway,
    private readonly ledger: LedgerService,
  ) {}

  /** Saves the refund first and sends it after, so that it survives a crash or an outage. */
  async request(actorId: string, paymentId: string, input: RefundInput): Promise<void> {
    const { id, attemptId, amountPaise, note } = input;
    const payment = await this.prisma.payment.findUnique({
      where: { id: paymentId },
      select: { orderId: true },
    });
    if (!payment) throw notFound('Payment');

    await this.prisma.$transaction(async (tx) => {
      await lockOrder(tx, payment.orderId);
      const existing = await tx.refund.findUnique({ where: { id } });
      if (existing) {
        if (existing.attemptId === attemptId && existing.amountPaise === amountPaise) return;
        throw conflict('REFUND_EXISTS', 'This refund was already asked for with other details.');
      }
      const attempt = await tx.paymentAttempt.findFirst({
        where: { id: attemptId, paymentId },
        include: { refunds: true },
      });
      if (!attempt) throw notFound('Payment');
      const left = refundable(attempt);
      if (amountPaise > left) {
        throw conflict(
          'REFUND_TOO_LARGE',
          left > 0
            ? `Only ${formatPaise(left)} of this payment is left to refund.`
            : 'There is nothing left to refund on this payment.',
        );
      }
      await tx.refund.create({
        data: { id, attemptId, amountPaise, note, reason: 'staff', requestedById: actorId },
      });
      await recordAudit(tx, {
        actorId,
        action: 'refund.requested',
        entityType: 'refund',
        entityId: id,
        details: { paymentId, amountPaise, note },
      });
    });
    await this.send(id);
  }

  /** Never throws: a refund that could not be sent stays pending, and the regular check retries it. */
  async send(id: string): Promise<void> {
    const refund = await this.prisma.refund.findFirst({
      where: { id, status: 'pending' },
      include: { attempt: true },
    });
    if (!refund) return;
    const { providerPaymentId } = refund.attempt;
    try {
      const isRetry = Date.now() - refund.createdAt.getTime() > FIRST_TRY_MS;
      const earlier = isRetry
        ? (await this.gateway.listPaymentRefunds(providerPaymentId)).find((r) => r.receipt === id)
        : undefined;
      await this.ledger.recordRefund(
        earlier ??
          (await this.gateway.refund(providerPaymentId, { id, amountPaise: refund.amountPaise })),
      );
    } catch (error) {
      const isFinal = error instanceof GatewayRefusal;
      this.logger.error(`Refund ${id} ${isFinal ? 'was refused' : 'will be retried'}: ${error}`);
      await this.prisma.refund.updateMany({
        where: { id, status: 'pending' },
        // Touching the row puts it at the back of the queue.
        data: isFinal
          ? { status: 'failed', failureReason: error.message.slice(0, 300) }
          : { updatedAt: new Date() },
      });
    }
  }
}
