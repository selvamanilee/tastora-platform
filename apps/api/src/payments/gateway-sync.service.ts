import { Injectable, Logger } from '@nestjs/common';
import type { GatewayPayment, GatewayRefund } from './gateway-entities';
import { LedgerService, type Recorded } from './ledger.service';
import { GatewayRefusal, PaymentGateway } from './payment-gateway';
import { RefundsService } from './refunds.service';

/** Brings the ledger up to date with Razorpay, whichever way the news comes. */
@Injectable()
export class GatewaySyncService {
  private readonly logger = new Logger(GatewaySyncService.name);

  constructor(
    private readonly gateway: PaymentGateway,
    private readonly ledger: LedgerService,
    private readonly refunds: RefundsService,
  ) {}

  async payment(news: GatewayPayment): Promise<Recorded> {
    const recorded = await this.ledger.recordPayment(news);
    if (recorded.kind === 'recorded' && recorded.refundId) {
      // Not waited for: Razorpay expects an answer to a webhook within five seconds.
      this.refunds
        .send(recorded.refundId)
        .catch((error: unknown) => this.logger.error(`Refund not sent: ${error}`));
    }
    return recorded;
  }

  async refund(news: GatewayRefund): Promise<Recorded> {
    const recorded = await this.ledger.recordRefund(news);
    if (recorded.kind === 'recorded') return recorded;
    // Its payment's own news may have been lost, or be still on the way.
    try {
      await this.payment(await this.gateway.getPayment(news.paymentId));
    } catch (error) {
      if (error instanceof GatewayRefusal) return recorded;
      throw error;
    }
    return this.ledger.recordRefund(news);
  }

  /** Asks Razorpay about every try at paying for one order. */
  async order(providerOrderId: string): Promise<void> {
    const payments = await this.gateway.listOrderPayments(providerOrderId);
    // The oldest first, so that of two that went through, the first pays for the order.
    payments.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
    for (const payment of payments) await this.payment(payment);
  }
}
