import { HttpStatus, Logger } from '@nestjs/common';
import { z } from 'zod';
import { ApiException } from '../common/api-exception';
import type { Env } from '../config/config.module';
import {
  type GatewayPayment,
  gatewayPaymentSchema,
  type GatewayRefund,
  gatewayRefundSchema,
} from './gateway-entities';
import { isSigned } from './signature';

/** Below the browser's own limit, so that the customer gets Tastora's message. */
const TIMEOUT_MS = 8_000;
const PAGE_SIZE = 100;
/** Razorpay takes the money of a payment that was authorized within this time of starting. */
const CAPTURE_WITHIN_MINUTES = 30;

/** Razorpay looked at the request and said no. Sending it again will not help. */
export class GatewayRefusal extends Error {}
/** No answer, or none that settles anything. What was asked for may still have happened. */
export class GatewayUnavailable extends Error {}

export interface Period {
  from: Date;
  /** Included. */
  to: Date;
}

export abstract class PaymentGateway {
  abstract readonly isEnabled: boolean;
  /** Where the browser gets the checkout from, and the public key it needs. */
  abstract readonly checkout: { scriptUrl: string; keyId: string };
  /** Returns Razorpay's id for the order. */
  abstract createOrder(input: { receipt: string; amountPaise: number }): Promise<string>;
  abstract getPayment(id: string): Promise<GatewayPayment>;
  abstract listOrderPayments(providerOrderId: string): Promise<GatewayPayment[]>;
  abstract listPayments(period: Period): Promise<GatewayPayment[]>;
  abstract refund(
    paymentId: string,
    input: { id: string; amountPaise: number },
  ): Promise<GatewayRefund>;
  abstract getRefund(id: string): Promise<GatewayRefund>;
  abstract listPaymentRefunds(paymentId: string): Promise<GatewayRefund[]>;
  abstract listRefunds(period: Period): Promise<GatewayRefund[]>;
  /** Whether the browser's news of a payment really comes from Razorpay. */
  abstract isCheckoutSigned(orderId: string, paymentId: string, signature: string): boolean;
  abstract isWebhookSigned(body: Buffer, signature: string | undefined): boolean;
}

export const paymentsUnavailable = () =>
  new ApiException(
    HttpStatus.SERVICE_UNAVAILABLE,
    'PAYMENTS_UNAVAILABLE',
    'We can’t reach our payment partner right now. Try again in a minute.',
  );

const errorSchema = z.object({ error: z.object({ description: z.string() }) });

export class RazorpayGateway extends PaymentGateway {
  private readonly logger = new Logger('Razorpay');
  private readonly baseUrl: string;
  private readonly keyId: string;
  private readonly keySecret: string;
  private readonly webhookSecret: string;
  readonly isEnabled: boolean;
  readonly checkout: PaymentGateway['checkout'];

  constructor(env: Env) {
    super();
    this.keyId = env.RAZORPAY_KEY_ID ?? '';
    this.keySecret = env.RAZORPAY_KEY_SECRET ?? '';
    this.webhookSecret = env.RAZORPAY_WEBHOOK_SECRET ?? '';
    this.isEnabled = Boolean(this.keyId);
    this.baseUrl = env.RAZORPAY_FAKE_URL ?? 'https://api.razorpay.com';
    this.checkout = {
      keyId: this.keyId,
      scriptUrl: new URL(
        '/v1/checkout.js',
        env.RAZORPAY_FAKE_URL ?? 'https://checkout.razorpay.com',
      ).href,
    };
  }

  async createOrder({ receipt, amountPaise }: { receipt: string; amountPaise: number }) {
    const order = await this.call('/orders', z.object({ id: z.string().min(1) }), {
      amount: amountPaise,
      currency: 'INR',
      receipt,
      payment: {
        capture: 'automatic',
        capture_options: {
          automatic_expiry_period: CAPTURE_WITHIN_MINUTES,
          manual_expiry_period: CAPTURE_WITHIN_MINUTES,
          refund_speed: 'normal',
        },
      },
    });
    return order.id;
  }

  getPayment(id: string) {
    return this.call(`/payments/${encodeURIComponent(id)}`, gatewayPaymentSchema);
  }

  listOrderPayments(providerOrderId: string) {
    return this.list(
      `/orders/${encodeURIComponent(providerOrderId)}/payments`,
      gatewayPaymentSchema,
    );
  }

  listPayments(period: Period) {
    return this.listAll('/payments', gatewayPaymentSchema, period);
  }

  refund(paymentId: string, { id, amountPaise }: { id: string; amountPaise: number }) {
    return this.call(
      `/payments/${encodeURIComponent(paymentId)}/refund`,
      gatewayRefundSchema,
      { amount: amountPaise, speed: 'normal', receipt: id },
      { 'X-Refund-Idempotency': id },
    );
  }

  getRefund(id: string) {
    return this.call(`/refunds/${encodeURIComponent(id)}`, gatewayRefundSchema);
  }

  listPaymentRefunds(paymentId: string) {
    return this.list(
      `/payments/${encodeURIComponent(paymentId)}/refunds?count=${PAGE_SIZE}`,
      gatewayRefundSchema,
    );
  }

  listRefunds(period: Period) {
    return this.listAll('/refunds', gatewayRefundSchema, period);
  }

  isCheckoutSigned(orderId: string, paymentId: string, signature: string) {
    return isSigned(this.keySecret, `${orderId}|${paymentId}`, signature);
  }

  isWebhookSigned(body: Buffer, signature: string | undefined) {
    return isSigned(this.webhookSecret, body, signature);
  }

  private async list<T>(path: string, item: z.ZodType<T>): Promise<T[]> {
    return (await this.call(path, z.object({ items: z.array(item) }))).items;
  }

  private async listAll<T extends { id: string }>(
    path: string,
    item: z.ZodType<T>,
    { from, to }: Period,
  ): Promise<T[]> {
    // The latest come first, so something new pushes others onto the next page, where they repeat.
    const found = new Map<string, T>();
    for (let skip = 0; ; skip += PAGE_SIZE) {
      const query = new URLSearchParams({
        from: `${Math.floor(from.getTime() / 1000)}`,
        to: `${Math.floor(to.getTime() / 1000)}`,
        count: `${PAGE_SIZE}`,
        skip: `${skip}`,
      });
      const items = await this.list(`${path}?${query}`, item);
      for (const one of items) found.set(one.id, one);
      if (items.length < PAGE_SIZE) return [...found.values()];
    }
  }

  private async call<T>(
    path: string,
    schema: z.ZodType<T>,
    body?: object,
    headers: Record<string, string> = {},
  ): Promise<T> {
    if (!this.isEnabled) throw new GatewayUnavailable('Online payment is switched off');
    let response: Response;
    let json: unknown;
    try {
      response = await fetch(new URL(`/v1${path}`, this.baseUrl), {
        method: body ? 'POST' : 'GET',
        headers: {
          authorization: `Basic ${Buffer.from(`${this.keyId}:${this.keySecret}`).toString('base64')}`,
          ...(body && { 'content-type': 'application/json' }),
          ...headers,
        },
        body: body && JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      json = await response.json();
    } catch (cause) {
      throw new GatewayUnavailable(`No answer to ${path}`, { cause });
    }
    if (response.ok) {
      const parsed = schema.safeParse(json);
      if (parsed.success) return parsed.data;
      throw new GatewayUnavailable(
        `Unexpected answer to ${path}: ${parsed.error.issues.map((i) => i.path.join('.')).join(', ')}`,
      );
    }
    const why = errorSchema.safeParse(json).data?.error.description ?? `status ${response.status}`;
    if (response.status === 400 || response.status === 404) throw new GatewayRefusal(why);
    // 401 means that the keys are wrong, which trying again after a fix does solve.
    this.logger.error(`${path} answered ${response.status}: ${why}`);
    throw new GatewayUnavailable(why);
  }
}
