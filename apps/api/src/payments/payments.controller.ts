import {
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  type RawBodyRequest,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import {
  adminPaymentSchema,
  type CreatePaymentInput,
  createPaymentSchema,
  orderSchema,
  paymentSchema,
  paymentStartSchema,
  type RefundInput,
  refundSchema,
  type VerifyPaymentInput,
  verifyPaymentSchema,
} from '@tastora/schemas';
import type { Request } from 'express';
import { Auth, type Principal, Public, RequirePermission } from '../auth/access.decorators';
import { ApiException } from '../common/api-exception';
import { ApiContract, ValidBody } from '../common/zod';
import { AdminPaymentsService } from './admin-payments.service';
import { PaymentsService } from './payments.service';
import { RefundsService } from './refunds.service';
import { WebhookService } from './webhook.service';

@ApiTags('Payments')
@Controller('payments')
export class PaymentsController {
  constructor(
    private readonly payments: PaymentsService,
    private readonly refunds: RefundsService,
    private readonly admin: AdminPaymentsService,
    private readonly webhooks: WebhookService,
  ) {}

  @Post('create')
  @HttpCode(200)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Pay for your order in cash, or get what Razorpay’s checkout needs' })
  @ApiContract({ body: createPaymentSchema, response: paymentStartSchema })
  create(@Auth() { user }: Principal, @ValidBody(createPaymentSchema) input: CreatePaymentInput) {
    return this.payments.create(user, input);
  }

  @Post('verify')
  @HttpCode(200)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Confirm what Razorpay’s checkout told the browser' })
  @ApiContract({ body: verifyPaymentSchema, response: orderSchema })
  verify(@Auth() { user }: Principal, @ValidBody(verifyPaymentSchema) input: VerifyPaymentInput) {
    return this.payments.verify(user.id, input);
  }

  @Public()
  @SkipThrottle()
  @Post('webhook/razorpay')
  @HttpCode(204)
  @ApiOperation({ summary: 'For Razorpay only. Needs its signature' })
  async webhook(
    @Req() request: RawBodyRequest<Request>,
    @Headers('x-razorpay-signature') signature?: string,
    @Headers('x-razorpay-event-id') eventId?: string,
  ): Promise<void> {
    if (!request.rawBody) {
      throw new ApiException(HttpStatus.BAD_REQUEST, 'INVALID_INPUT', 'Send the event as JSON.');
    }
    await this.webhooks.handle(request.rawBody, signature, eventId);
  }

  @Get(':id')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'One of your payments, with every try and refund' })
  @ApiContract({ response: paymentSchema })
  get(@Auth() { user }: Principal, @Param('id', ParseUUIDPipe) id: string) {
    return this.payments.get(user.id, id);
  }

  @Post(':id/refund')
  @HttpCode(200)
  @RequirePermission('payments:manage')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Refund some or all of a payment. Repeating an id refunds once' })
  @ApiContract({ body: refundSchema, response: adminPaymentSchema })
  async refund(
    @Auth() { user }: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @ValidBody(refundSchema) input: RefundInput,
  ) {
    await this.refunds.request(user.id, id, input);
    return this.admin.get(id);
  }
}
