import {
  type AdminPayment,
  type AdminPaymentSummary,
  type AdminRefund,
  ATTEMPT_STATUSES,
  type OnlineCheckout,
  type OrderPayment,
  type Page,
  type Payment,
  PAYMENT_PROVIDERS,
  PAYMENT_STATUSES,
  type PaymentAttempt,
  type PaymentSettings,
  type Reconciliation,
  RECONCILIATION_ISSUES,
  RECONCILIATION_STATUSES,
  type ReconciliationSummary,
  REFUND_REASONS,
  REFUND_STATUSES,
} from '@tastora/types';
import { z } from 'zod';
import { nullableText, pageOf, text } from './fields';

// --- Requests ---

/** Carries no amount: the API takes it from the order. */
export const createPaymentSchema = z.strictObject({
  orderId: z.uuid(),
  provider: z.enum(PAYMENT_PROVIDERS),
});

/** What Razorpay's checkout hands to the browser after a payment. */
export const verifyPaymentSchema = z.strictObject({
  providerOrderId: z.string().min(1).max(100),
  providerPaymentId: z.string().regex(/^pay_\w{1,60}$/),
  signature: z.string().regex(/^[0-9a-f]{64}$/),
});

export const refundSchema = z.strictObject({
  /** Made once for each refund that is meant, and sent again when retrying. */
  id: z.uuid(),
  attemptId: z.uuid(),
  amountPaise: z.number('Enter an amount.').int().min(100, 'Refund at least ₹1.'),
  note: text(300, 'Say why, for the records.'),
});

export const paymentSettingsSchema = z.strictObject({
  isCashEnabled: z.boolean(),
  cashMaxPaise: z
    .number('Enter an amount.')
    .int()
    .min(0, 'Enter an amount.')
    .max(10_000_000, 'Enter up to ₹1,00,000.'),
  cashAfterPaidOrders: z
    .number('Enter a whole number, or 0.')
    .int('Enter a whole number, or 0.')
    .min(0, 'Enter a whole number, or 0.')
    .max(100, 'Enter up to 100.'),
}) satisfies z.ZodType<PaymentSettings>;

const pageFields = {
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
};
export const adminPaymentListQuerySchema = z.strictObject({
  provider: z.enum(PAYMENT_PROVIDERS).optional(),
  status: z.enum(PAYMENT_STATUSES).optional(),
  search: z.string().trim().max(100).default(''),
  ...pageFields,
});
export const adminRefundListQuerySchema = z.strictObject({
  status: z.enum(REFUND_STATUSES).optional(),
  ...pageFields,
});
export const reconciliationListQuerySchema = z.strictObject(pageFields);
export const reconcileSchema = z.strictObject({ day: z.iso.date('Choose a day.') });

export type CreatePaymentInput = z.output<typeof createPaymentSchema>;
export type VerifyPaymentInput = z.output<typeof verifyPaymentSchema>;
export type RefundInput = z.output<typeof refundSchema>;
export type PaymentSettingsInput = z.output<typeof paymentSettingsSchema>;
export type AdminPaymentListQuery = z.output<typeof adminPaymentListQuerySchema>;
export type AdminRefundListQuery = z.output<typeof adminRefundListQuerySchema>;
export type ReconciliationListQuery = z.output<typeof reconciliationListQuerySchema>;
export type ReconcileInput = z.output<typeof reconcileSchema>;

// --- Responses ---

const attemptFields = {
  id: z.uuid(),
  reference: z.string(),
  status: z.enum(ATTEMPT_STATUSES),
  amountPaise: z.number(),
  method: nullableText,
  failureReason: nullableText,
  startedAt: z.string(),
};
const attemptSchema = z.object({
  ...attemptFields,
  refunds: z.array(
    z.object({
      id: z.uuid(),
      amountPaise: z.number(),
      status: z.enum(REFUND_STATUSES),
      createdAt: z.string(),
    }),
  ),
}) satisfies z.ZodType<PaymentAttempt>;

export const orderPaymentSchema = z.object({
  due: z
    .object({ payBy: z.string(), canPayOnline: z.boolean(), cashProblem: nullableText })
    .nullable(),
  provider: z.enum(PAYMENT_PROVIDERS).nullable(),
  paidAt: nullableText,
  attempts: z.array(attemptSchema),
}) satisfies z.ZodType<OrderPayment>;

export const onlineCheckoutSchema = z.object({
  scriptUrl: z.url(),
  keyId: z.string(),
  providerOrderId: z.string(),
  amountPaise: z.number(),
  prefill: z.object({ name: nullableText, email: nullableText, phone: z.string() }),
}) satisfies z.ZodType<OnlineCheckout>;

const paymentFields = {
  id: z.uuid(),
  orderId: z.uuid(),
  provider: z.enum(PAYMENT_PROVIDERS),
  status: z.enum(PAYMENT_STATUSES),
  amountPaise: z.number(),
  createdAt: z.string(),
};
export const paymentSchema = z.object({
  ...paymentFields,
  paidAt: nullableText,
  attempts: z.array(attemptSchema),
}) satisfies z.ZodType<Payment>;

export const adminPaymentPageSchema = pageOf(
  z.object({
    ...paymentFields,
    restaurantName: z.string(),
    customerName: nullableText,
    refundedPaise: z.number(),
    failureReason: nullableText,
  }),
) satisfies z.ZodType<Page<AdminPaymentSummary>>;

const adminRefundSchema = z.object({
  id: z.uuid(),
  paymentId: z.uuid(),
  restaurantName: z.string(),
  reference: nullableText,
  amountPaise: z.number(),
  reason: z.enum(REFUND_REASONS),
  note: z.string(),
  status: z.enum(REFUND_STATUSES),
  failureReason: nullableText,
  requestedBy: nullableText,
  createdAt: z.string(),
}) satisfies z.ZodType<AdminRefund>;
export const adminRefundPageSchema = pageOf(adminRefundSchema);

export const adminPaymentSchema = z.object({
  ...paymentFields,
  restaurantName: z.string(),
  customerName: nullableText,
  customerContact: nullableText,
  paidAt: nullableText,
  attempts: z.array(
    z.object({
      ...attemptFields,
      feePaise: z.number().nullable(),
      refundablePaise: z.number(),
      refunds: z.array(adminRefundSchema),
    }),
  ),
}) satisfies z.ZodType<AdminPayment>;

const reconciliationSummarySchema = z.object({
  id: z.uuid(),
  day: z.string(),
  status: z.enum(RECONCILIATION_STATUSES),
  createdAt: z.string(),
  requestedBy: nullableText,
  capturedPaise: z.number(),
  theirCapturedPaise: z.number(),
  refundedPaise: z.number(),
  theirRefundedPaise: z.number(),
  feePaise: z.number(),
  fixedCount: z.number(),
  openCount: z.number(),
}) satisfies z.ZodType<ReconciliationSummary>;
export const reconciliationPageSchema = pageOf(reconciliationSummarySchema);
export const reconciliationSchema = reconciliationSummarySchema.extend({
  issues: z.array(
    z.object({
      id: z.uuid(),
      kind: z.enum(RECONCILIATION_ISSUES),
      reference: z.string(),
      ourPaise: z.number().nullable(),
      theirPaise: z.number().nullable(),
      isFixed: z.boolean(),
    }),
  ),
}) satisfies z.ZodType<Reconciliation>;
