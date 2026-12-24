import type { AttemptStatus, RefundStatus } from '@tastora/types';
import { z } from 'zod';

// What Razorpay sends, cut down to what Tastora uses. Card, bank and UPI details that come with it
// are dropped here, before anything can store or log them.

export interface GatewayPayment {
  id: string;
  /** Null for a payment that was made without an order, so not by Tastora. */
  orderId: string | null;
  amountPaise: number;
  currency: string;
  status: AttemptStatus;
  refundedPaise: number;
  method: string | null;
  feePaise: number | null;
  failureReason: string | null;
  createdAt: Date;
}

export interface GatewayRefund {
  id: string;
  paymentId: string;
  amountPaise: number;
  status: Exclude<RefundStatus, 'pending'>;
  /** Tastora's own id for it, unless it was made in Razorpay's dashboard. */
  receipt: string | null;
  createdAt: Date;
}

const paise = z.number().int().min(0);
const fromUnix = (seconds: number) => new Date(seconds * 1000);

export const gatewayPaymentSchema = z
  .object({
    id: z.string().min(1),
    order_id: z.string().nullish(),
    amount: paise,
    currency: z.string(),
    status: z.enum(['created', 'authorized', 'captured', 'refunded', 'failed']),
    captured: z.boolean().nullish(),
    amount_refunded: paise.nullish(),
    method: z.string().max(40).nullish(),
    fee: paise.nullish(),
    error_description: z.string().nullish(),
    created_at: z.number(),
  })
  .transform((p): GatewayPayment => ({
    id: p.id,
    orderId: p.order_id ?? null,
    amountPaise: p.amount,
    currency: p.currency,
    // Razorpay calls money that it never took, and gave back, refunded too.
    status: p.status === 'refunded' ? (p.captured === false ? 'released' : 'captured') : p.status,
    refundedPaise: p.amount_refunded ?? 0,
    method: p.method ?? null,
    feePaise: p.fee ?? null,
    failureReason: p.status === 'failed' ? (p.error_description?.slice(0, 300) ?? null) : null,
    createdAt: fromUnix(p.created_at),
  }));

export const gatewayRefundSchema = z
  .object({
    id: z.string().min(1),
    payment_id: z.string().min(1),
    amount: paise,
    status: z.enum(['pending', 'processed', 'failed']),
    receipt: z.string().nullish(),
    created_at: z.number(),
  })
  .transform((r): GatewayRefund => ({
    id: r.id,
    paymentId: r.payment_id,
    amountPaise: r.amount,
    status: r.status === 'pending' ? 'processing' : r.status,
    receipt: r.receipt ?? null,
    createdAt: fromUnix(r.created_at),
  }));

const holding = <T extends z.ZodType>(entity: T) => z.object({ entity });
export const webhookSchema = z.object({
  event: z.string().max(100),
  payload: z.object({
    payment: holding(gatewayPaymentSchema).optional(),
    refund: holding(gatewayRefundSchema).optional(),
  }),
});
