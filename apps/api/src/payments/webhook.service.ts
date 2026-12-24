import { createHash } from 'node:crypto';
import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { ApiException } from '../common/api-exception';
import { PrismaService } from '../database/prisma.service';
import { webhookSchema } from './gateway-entities';
import { GatewaySyncService } from './gateway-sync.service';
import { PaymentGateway } from './payment-gateway';

@Injectable()
export class WebhookService {
  private readonly logger = new Logger(WebhookService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly gateway: PaymentGateway,
    private readonly sync: GatewaySyncService,
  ) {}

  /** An error makes Razorpay send the event again, for up to a day. */
  async handle(body: Buffer, signature?: string, eventId?: string): Promise<void> {
    if (!this.gateway.isWebhookSigned(body, signature)) {
      throw new ApiException(HttpStatus.UNAUTHORIZED, 'BAD_SIGNATURE', 'The signature is wrong.');
    }
    const id = eventId?.slice(0, 200) || createHash('sha256').update(body).digest('hex');
    if (await this.prisma.paymentWebhookEvent.findUnique({ where: { id } })) return;

    const parsed = webhookSchema.safeParse(JSON.parse(body.toString()));
    if (!parsed.success) {
      // Such as an event about something Tastora does not use. Sending it again would change nothing.
      this.logger.warn(`Webhook ${id} was not understood`);
      return;
    }
    const { event, payload } = parsed.data;
    const payment = payload.payment?.entity;
    const refund = payload.refund?.entity;
    // Twins that arrive together may both get here. Recording the same news twice changes nothing.
    if (payment) await this.sync.payment(payment);
    if (refund) await this.sync.refund(refund);
    await this.prisma.paymentWebhookEvent.createMany({
      data: { id, type: event, subjectId: refund?.id ?? payment?.id },
      skipDuplicates: true,
    });
  }
}
