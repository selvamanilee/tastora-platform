export const PAYMENT_PROVIDERS = ['razorpay', 'cash'] as const;
export type PaymentProvider = (typeof PAYMENT_PROVIDERS)[number];

/** `pending` cash is still to be collected. */
export const PAYMENT_STATUSES = ['pending', 'paid', 'cancelled'] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

/** `released`: authorized, but not completed in time, so the bank gives the money back. */
export const ATTEMPT_STATUSES = [
  'created',
  'failed',
  'authorized',
  'released',
  'captured',
] as const;
export type AttemptStatus = (typeof ATTEMPT_STATUSES)[number];

/** `pending`: saved, but Razorpay has not accepted it yet. */
export const REFUND_STATUSES = ['pending', 'processing', 'failed', 'processed'] as const;
export type RefundStatus = (typeof REFUND_STATUSES)[number];

/** `not_needed`: the money came after the order lapsed or was paid another way. */
export const REFUND_REASONS = ['not_needed', 'staff', 'order_stopped', 'provider'] as const;
export type RefundReason = (typeof REFUND_REASONS)[number];

/** One try at paying online. No card, account or UPI details are kept. */
export interface PaymentAttempt {
  id: string;
  /** What Razorpay calls it, to quote when asking for help. */
  reference: string;
  status: AttemptStatus;
  amountPaise: number;
  /** Such as `upi` or `card`. */
  method: string | null;
  failureReason: string | null;
  startedAt: string;
  refunds: { id: string; amountPaise: number; status: RefundStatus; createdAt: string }[];
}

/** How an order is, or can be, paid. */
export interface OrderPayment {
  /** Null when there is nothing to pay any more, or no time left to. */
  due: {
    payBy: string;
    canPayOnline: boolean;
    /** Why it cannot be paid in cash. Null when it can. */
    cashProblem: string | null;
  } | null;
  /** How the order was placed. */
  provider: PaymentProvider | null;
  paidAt: string | null;
  /** The latest first. */
  attempts: PaymentAttempt[];
}

/** What the browser hands to Razorpay's checkout. */
export interface OnlineCheckout {
  scriptUrl: string;
  keyId: string;
  providerOrderId: string;
  amountPaise: number;
  prefill: { name: string | null; email: string | null; phone: string };
}

export interface Payment {
  id: string;
  orderId: string;
  provider: PaymentProvider;
  status: PaymentStatus;
  amountPaise: number;
  createdAt: string;
  paidAt: string | null;
  attempts: PaymentAttempt[];
}

export interface PaymentSettings {
  isCashEnabled: boolean;
  /** The largest order that can be paid in cash. */
  cashMaxPaise: number;
  /** How many orders a customer must have paid online first. 0 is none. */
  cashAfterPaidOrders: number;
}

export interface AdminPaymentSummary {
  id: string;
  orderId: string;
  orderNumber: number;
  restaurantName: string;
  customerName: string | null;
  provider: PaymentProvider;
  status: PaymentStatus;
  amountPaise: number;
  refundedPaise: number;
  /** Of the latest try, when that failed. */
  failureReason: string | null;
  createdAt: string;
}

export interface AdminRefund {
  id: string;
  paymentId: string;
  restaurantName: string;
  /** Razorpay's name for it, once there is one. */
  reference: string | null;
  amountPaise: number;
  reason: RefundReason;
  note: string;
  status: RefundStatus;
  failureReason: string | null;
  requestedBy: string | null;
  createdAt: string;
}

export interface AdminPayment {
  id: string;
  orderId: string;
  orderNumber: number;
  restaurantName: string;
  customerName: string | null;
  customerContact: string | null;
  provider: PaymentProvider;
  status: PaymentStatus;
  amountPaise: number;
  createdAt: string;
  paidAt: string | null;
  attempts: (Omit<PaymentAttempt, 'refunds'> & {
    feePaise: number | null;
    /** What has not been refunded, or set aside for a refund. */
    refundablePaise: number;
    refunds: AdminRefund[];
  })[];
}

export const RECONCILIATION_STATUSES = ['running', 'done', 'failed'] as const;
export type ReconciliationStatus = (typeof RECONCILIATION_STATUSES)[number];

export const RECONCILIATION_ISSUES = [
  /** Razorpay had something newer, for example because a webhook was lost. */
  'behind',
  'amount_differs',
  /** Recorded here, but Razorpay does not list it. */
  'missing_there',
  /** Razorpay has a payment that belongs to no Tastora order. */
  'not_ours',
] as const;
export type ReconciliationIssueKind = (typeof RECONCILIATION_ISSUES)[number];

/** One comparison of a day's records with Razorpay's. */
export interface ReconciliationSummary {
  id: string;
  /** `2026-12-24`, in India time. */
  day: string;
  status: ReconciliationStatus;
  createdAt: string;
  /** Null for the automatic one. */
  requestedBy: string | null;
  capturedPaise: number;
  theirCapturedPaise: number;
  refundedPaise: number;
  theirRefundedPaise: number;
  /** Razorpay's fees, with their tax. */
  feePaise: number;
  fixedCount: number;
  openCount: number;
}

export interface Reconciliation extends ReconciliationSummary {
  issues: {
    id: string;
    kind: ReconciliationIssueKind;
    reference: string;
    ourPaise: number | null;
    theirPaise: number | null;
    isFixed: boolean;
  }[];
}
