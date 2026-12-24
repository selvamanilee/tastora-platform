import type { OrderActor, OrderStatus } from '@tastora/types';

/** Every way an order can go, and who may take it there. Anything else is refused. */
export const MOVES: Record<OrderStatus, Partial<Record<OrderStatus, readonly OrderActor[]>>> = {
  // `customer` places an order by choosing cash. Tastora does when Razorpay has the money.
  awaiting_payment: {
    placed: ['customer', 'system'],
    payment_failed: ['system'],
    cancelled: ['customer'],
  },
  placed: {
    accepted: ['restaurant'],
    rejected: ['restaurant', 'system'],
    cancelled: ['customer'],
  },
  // From here food is being made, so only the restaurant can stop it.
  accepted: { preparing: ['restaurant'], cancelled: ['customer', 'restaurant'] },
  preparing: { ready: ['restaurant'], cancelled: ['restaurant'] },
  // Leaves only with the delivery partner who took the job.
  ready: { picked_up: ['rider'], cancelled: ['restaurant'] },
  picked_up: { delivered: ['rider'], undelivered: ['rider'] },
  delivered: {},
  undelivered: {},
  payment_failed: {},
  rejected: {},
  cancelled: {},
};

export const canMove = (from: OrderStatus, to: OrderStatus, actor: OrderActor): boolean =>
  MOVES[from][to]?.includes(actor) ?? false;

/**
 * Over without food being made for nothing: the customer gets back their money and their coupon's use.
 * What an undelivered order gives back is for staff to decide.
 */
export const STOPPED_STATUSES = ['payment_failed', 'rejected', 'cancelled'] as const;
export const isStopped = (status: OrderStatus): boolean =>
  (STOPPED_STATUSES as readonly OrderStatus[]).includes(status);

/** A restaurant that has not answered by then has turned the order down. */
const ANSWER_WITHIN_MS = 10 * 60_000;
export const answerBy = (order: { status: OrderStatus; placedAt: Date | null }): Date | null =>
  order.status === 'placed' && order.placedAt
    ? new Date(order.placedAt.getTime() + ANSWER_WITHIN_MS)
    : null;
export const unansweredSince = () => new Date(Date.now() - ANSWER_WITHIN_MS);
