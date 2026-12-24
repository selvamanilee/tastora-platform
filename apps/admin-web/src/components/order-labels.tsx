import type { DeliveryStatus, OrderStatus, OrderStopReason, OrderView } from '@tastora/types';
import { StatusTag, type StatusTone } from '@tastora/ui';

const STATUS: Record<OrderStatus, [StatusTone, string]> = {
  awaiting_payment: ['neutral', 'Not paid yet'],
  placed: ['waiting', 'Waiting for the restaurant'],
  accepted: ['waiting', 'Accepted'],
  preparing: ['waiting', 'Cooking'],
  ready: ['waiting', 'Ready'],
  picked_up: ['waiting', 'On its way'],
  delivered: ['good', 'Delivered'],
  undelivered: ['bad', 'Not delivered'],
  payment_failed: ['neutral', 'Never paid'],
  rejected: ['bad', 'Turned down'],
  cancelled: ['neutral', 'Cancelled'],
};
export const ORDER_LABEL = Object.fromEntries(
  Object.entries(STATUS).map(([status, [, label]]) => [status, label]),
) as Record<OrderStatus, string>;

/** The moments in an order's life, looking back. */
export const EVENT_LABEL: Record<OrderStatus, string> = {
  ...ORDER_LABEL,
  awaiting_payment: 'Ordered',
  placed: 'Sent to the restaurant',
  preparing: 'Started cooking',
  picked_up: 'Collected',
};

export function OrderTag({ status }: { status: OrderStatus }) {
  const [tone, label] = STATUS[status];
  return <StatusTag tone={tone}>{label}</StatusTag>;
}

export const VIEW_LABEL: Record<OrderView, string> = {
  all: 'Every order',
  active: 'Under way',
  late: 'Late',
  undelivered: 'Not delivered',
};

export const STOP_REASON: Record<OrderStopReason, string> = {
  sold_out: 'Something was sold out',
  too_busy: 'The kitchen was too busy',
  closing: 'The kitchen was closing',
  other: 'Another reason',
  no_answer: 'Nobody answered in time',
  unreachable: 'The customer couldn’t be reached',
  wrong_address: 'The address was wrong',
  refused: 'The customer didn’t want it',
};

export const DELIVERY_LABEL: Record<DeliveryStatus, string> = {
  offered: 'Asked',
  accepted: 'Going to the restaurant',
  picked_up: 'Collected it',
  delivered: 'Delivered it',
  undelivered: 'Couldn’t deliver it',
  declined: 'Said no',
  expired: 'Didn’t answer',
  released: 'Gave it back',
  cancelled: 'The order was stopped',
};
