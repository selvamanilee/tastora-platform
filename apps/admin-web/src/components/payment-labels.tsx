import type {
  AttemptStatus,
  PaymentProvider,
  PaymentStatus,
  RefundReason,
  RefundStatus,
} from '@tastora/types';
import { StatusTag, type StatusTone } from '@tastora/ui';

export const PROVIDER_LABEL: Record<PaymentProvider, string> = {
  razorpay: 'Online',
  cash: 'Cash',
};
export const PAYMENT_LABEL: Record<PaymentStatus, string> = {
  pending: 'Not paid yet',
  paid: 'Paid',
  cancelled: 'Cancelled',
};
export const REFUND_LABEL: Record<RefundStatus, string> = {
  pending: 'Waiting to send',
  processing: 'Under way',
  processed: 'Refunded',
  failed: 'Failed',
};
export const REASON_LABEL: Record<RefundReason, string> = {
  not_needed: 'Automatic: the order no longer needed this money',
  staff: 'Asked for by staff',
  order_stopped: 'Automatic: the order was cancelled or turned down',
  provider: 'Made in Razorpay’s dashboard',
};
const ATTEMPT_LABEL: Record<AttemptStatus, string> = {
  created: 'Not finished',
  failed: 'Failed',
  authorized: 'Being confirmed',
  released: 'Returned by the bank',
  captured: 'Money received',
};

const PAYMENT_TONE: Record<PaymentStatus, StatusTone> = {
  pending: 'waiting',
  paid: 'good',
  cancelled: 'neutral',
};
const REFUND_TONE: Record<RefundStatus, StatusTone> = {
  pending: 'waiting',
  processing: 'waiting',
  processed: 'good',
  failed: 'bad',
};
const ATTEMPT_TONE: Record<AttemptStatus, StatusTone> = {
  created: 'neutral',
  failed: 'bad',
  authorized: 'waiting',
  released: 'neutral',
  captured: 'good',
};

export const PaymentTag = ({ status }: { status: PaymentStatus }) => (
  <StatusTag tone={PAYMENT_TONE[status]}>{PAYMENT_LABEL[status]}</StatusTag>
);
export const RefundTag = ({ status }: { status: RefundStatus }) => (
  <StatusTag tone={REFUND_TONE[status]}>{REFUND_LABEL[status]}</StatusTag>
);
export const AttemptTag = ({ status }: { status: AttemptStatus }) => (
  <StatusTag tone={ATTEMPT_TONE[status]}>{ATTEMPT_LABEL[status]}</StatusTag>
);
