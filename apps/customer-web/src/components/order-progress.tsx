import { formatPaise } from '@tastora/schemas';
import type { Order, OrderEvent, OrderStatus, OrderStopReason } from '@tastora/types';
import { StatusTag, type StatusTone } from '@tastora/ui';
import { formatTime } from '@/lib/format';
import { Message } from './payment-panel';

const STATUS: Record<OrderStatus, [StatusTone, string]> = {
  awaiting_payment: ['waiting', 'Waiting for payment'],
  placed: ['waiting', 'Waiting for the restaurant'],
  accepted: ['good', 'Accepted'],
  preparing: ['good', 'Being made'],
  ready: ['good', 'Ready'],
  picked_up: ['good', 'On its way'],
  delivered: ['good', 'Delivered'],
  undelivered: ['bad', 'Not delivered'],
  payment_failed: ['bad', 'Not paid'],
  rejected: ['bad', 'Turned down'],
  cancelled: ['neutral', 'Cancelled'],
};

export function OrderStatusTag({ status }: { status: OrderStatus }) {
  const [tone, label] = STATUS[status];
  return <StatusTag tone={tone}>{label}</StatusTag>;
}

const REASON: Record<OrderStopReason, string> = {
  sold_out: 'Something you ordered is sold out.',
  too_busy: 'The kitchen is too busy right now.',
  closing: 'The kitchen is closing.',
  other: '',
  no_answer: 'They didn’t answer in time.',
  unreachable: 'Our delivery partner couldn’t reach you at the door or by phone.',
  wrong_address: 'Our delivery partner couldn’t find you at this address.',
  refused: 'The food wasn’t accepted at the door.',
};

/** Where an order stands, once there is nothing left to choose about paying. */
export function OrderProgress({ order }: { order: Order }) {
  const isStopped = ['payment_failed', 'rejected', 'cancelled'].includes(order.status);
  return (
    <Message>
      <p role="status">{describeStatus(order)}</p>
      <p className="mt-1">
        {order.status === 'undelivered'
          ? describeUndelivered(order)
          : isStopped
            ? describeRefund(order)
            : describePayment(order)}
      </p>
    </Message>
  );
}

function describeStatus({ status, restaurantName, answerBy, readyBy, timeline }: Order): string {
  const last = timeline.at(-1);
  const reason = last?.reason ? ` ${REASON[last.reason]}` : '';
  const ready = readyBy ? ` It should be ready around ${formatTime(readyBy)}.` : '';
  switch (status) {
    case 'placed':
      return answerBy
        ? `${restaurantName} has until ${formatTime(answerBy)} to accept your order. If they don’t, we’ll cancel it.`
        : `We’ve sent your order to ${restaurantName}.`;
    case 'accepted':
      return `${restaurantName} accepted your order.${ready}`;
    case 'preparing':
      return `${restaurantName} is making your food.${ready}`;
    case 'ready':
      return 'Your food is packed and waiting to be collected.';
    case 'picked_up':
      return 'Your food is on its way to you.';
    case 'delivered':
      return `Your food was delivered at ${formatTime(last!.at)}. Enjoy your meal.`;
    case 'undelivered':
      return `We couldn’t deliver your order.${reason}`;
    case 'payment_failed':
      return 'This order wasn’t paid in time, so we cancelled it.';
    case 'rejected':
      return `${restaurantName} couldn’t take your order.${reason}`;
    case 'cancelled':
      if (last?.actor === 'customer') return 'You cancelled this order.';
      if (last?.actor === 'staff') return 'Tastora support cancelled this order.';
      return `${restaurantName} had to cancel your order.${reason}`;
    case 'awaiting_payment':
      return '';
  }
}

function describePayment({ status, payment: { provider }, bill }: Order): string {
  const total = formatPaise(bill.totalPaise);
  if (provider === 'cash' && status === 'delivered') return `You paid ${total} in cash.`;
  if (provider === 'cash') return `Pay ${total} in cash when your food arrives.`;
  if (provider === 'razorpay') return `You paid ${total} online.`;
  return 'Your coupon covered everything, so there’s nothing to pay.';
}

/** Staff decide what goes back, because the food was made. */
const describeUndelivered = ({ payment: { provider } }: Order): string =>
  provider === 'razorpay'
    ? 'Our support team will look at your payment.'
    : 'You haven’t been charged.';

function describeRefund({ payment: { attempts } }: Order): string {
  if (attempts.some(({ refunds }) => refunds.length > 0)) {
    return 'We’re sending your payment back. You can follow the refund below.';
  }
  return attempts.length > 0
    ? 'If money left your account, it will be returned.'
    : 'You haven’t been charged.';
}

const EVENT: Record<OrderStatus, string> = {
  awaiting_payment: 'You made this order',
  placed: 'Sent to the restaurant',
  accepted: 'Accepted',
  preparing: 'Cooking started',
  ready: 'Packed',
  picked_up: 'Collected by our delivery partner',
  delivered: 'Delivered',
  undelivered: 'Couldn’t be delivered',
  payment_failed: 'Not paid in time',
  rejected: 'Turned down',
  cancelled: 'Cancelled',
};

export function OrderTimeline({ events }: { events: OrderEvent[] }) {
  return (
    <section aria-labelledby="timeline">
      <h2 id="timeline" className="text-2xl font-bold">
        What happened so far
      </h2>
      <ol className="mt-4">
        {events.map(({ status, at }, index) => (
          <li key={status} className="relative flex gap-4 pb-4 last:pb-0">
            {index < events.length - 1 && (
              <span
                aria-hidden
                className="absolute top-3 bottom-[-0.75rem] left-[0.4375rem] w-0.5 bg-leaf"
              />
            )}
            <span aria-hidden className="relative mt-1.5 size-4 shrink-0 rounded-full bg-leaf" />
            <span className="flex-1">{EVENT[status]}</span>
            <time dateTime={at} className="text-muted-foreground tabular-nums">
              {formatTime(at)}
            </time>
          </li>
        ))}
      </ol>
    </section>
  );
}
