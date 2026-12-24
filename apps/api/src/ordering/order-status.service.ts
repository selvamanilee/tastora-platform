import { HttpStatus, Injectable } from '@nestjs/common';
import { formatOrderNumber } from '@tastora/schemas';
import type {
  LiveEventName,
  NotificationKind,
  OrderActor,
  OrderStatus,
  OrderStopReason,
} from '@tastora/types';
import { ApiException } from '../common/api-exception';
import type { Order as OrderRow, Prisma } from '../generated/prisma/client';
import { type Listener, LiveEventsService } from '../live/live-events.service';
import { NotificationsService } from '../notifications/notifications.service';
import { AssignmentsService } from './assignments.service';
import { canMove, isStopped } from './order-moves';
import { shareOf } from './pricing';
import { refundable } from './refundable';

type Tx = Prisma.TransactionClient;

export interface Move {
  orderId: string;
  to: OrderStatus;
  actor: OrderActor;
  /** Who did it. Not known when Tastora did. */
  actorId?: string;
  reason?: OrderStopReason;
  readyBy?: Date;
}

/** Everything that changes an order or its payments does so while holding its row. */
export const lockOrder = (tx: Tx, orderId: string) =>
  tx.$queryRaw`SELECT 1 FROM orders WHERE id = ${orderId}::uuid FOR UPDATE`;

const NOW: Record<OrderStatus, string> = {
  awaiting_payment: 'This order is still waiting for payment.',
  placed: 'This order hasn’t been accepted yet.',
  accepted: 'This order has been accepted, but isn’t being made yet.',
  preparing: 'This order is already being made.',
  ready: 'This order is ready.',
  picked_up: 'This order is already on its way.',
  delivered: 'This order has been delivered.',
  undelivered: 'This order couldn’t be delivered.',
  payment_failed: 'This order wasn’t paid in time.',
  rejected: 'This order was turned down.',
  cancelled: 'This order has been cancelled.',
};

/**
 * The only place that changes the status of an order. The history, the news for the people
 * concerned, and money that has to go back are written in the same transaction.
 */
@Injectable()
export class OrderStatusService {
  constructor(
    private readonly notifications: NotificationsService,
    private readonly assignments: AssignmentsService,
    private readonly live: LiveEventsService,
  ) {}

  /** The first line of a new order's history. */
  async begin(tx: Tx, order: OrderRow): Promise<void> {
    await tx.orderStatusChange.create({
      data: {
        orderId: order.id,
        status: order.status,
        actor: 'customer',
        actorId: order.customerId,
        at: order.createdAt,
      },
    });
  }

  /**
   * Asking for the status an order already has changes nothing, so a repeated press is harmless.
   * Resolves to refunds that have to be sent once the transaction is over.
   */
  async move(tx: Tx, { orderId, to, actor, actorId, reason, readyBy }: Move): Promise<string[]> {
    await lockOrder(tx, orderId);
    const order = await tx.order.findUniqueOrThrow({
      where: { id: orderId },
      include: { branch: { select: { restaurant: { select: { id: true, ownerId: true } } } } },
    });
    if (order.status === to) return [];
    if (!canMove(order.status, to, actor)) {
      throw new ApiException(HttpStatus.CONFLICT, 'ORDER_MOVED_ON', NOW[order.status]);
    }
    const at = new Date();
    await tx.order.update({
      where: { id: orderId },
      data: { status: to, readyBy, ...(to === 'placed' && { placedAt: at }) },
    });
    await tx.orderStatusChange.create({
      data: { orderId, status: to, actor, actorId, reason, at },
    });
    if (to === 'delivered') await this.recordCommission(tx, order, at);
    const refunds = isStopped(to) ? await this.giveBack(tx, orderId) : [];
    if (isStopped(to)) await this.sendRiderAway(tx, order);

    // An order that was answered is not new any more.
    if (order.status === 'placed') await this.notifications.settle(tx, orderId, 'partner');
    const customer: Listener = { userId: order.customerId, audience: 'customer' };
    const restaurant: Listener = { userId: order.branch.restaurant.ownerId, audience: 'partner' };
    // Nobody at the restaurant knows of an order that was never placed.
    const isKnown = order.placedAt !== null || to === 'placed';
    const event = EVENTS[to];
    if (event) {
      await this.live.add(tx, event, orderId, [
        customer,
        ...(isKnown ? [restaurant] : []),
        ...(await this.rider(tx, orderId)),
      ]);
    }
    const forRestaurant = isKnown ? newsForRestaurant(to, actor) : null;
    const forCustomer = newsForCustomer(to, actor);
    const { restaurantName, branchName } = order;
    const number = formatOrderNumber(order.number);
    if (forRestaurant) {
      const values = { order: number, branch: branchName };
      await this.notifications.add(tx, forRestaurant, values, restaurant, { orderId });
    }
    if (forCustomer) {
      const values = { restaurant: restaurantName };
      await this.notifications.add(tx, forCustomer, values, customer, { orderId });
    }
    return refunds;
  }

  /** What the restaurant earned with a delivered order, and Tastora's part of it. */
  private async recordCommission(
    tx: Tx,
    order: OrderRow & { branch: { restaurant: { id: string } } },
    completedAt: Date,
  ): Promise<void> {
    const { subtotalPaise: foodPaise, packagingFeePaise, commissionBasisPoints } = order;
    const commissionPaise = shareOf(foodPaise, commissionBasisPoints);
    await tx.commission.create({
      data: {
        orderId: order.id,
        restaurantId: order.branch.restaurant.id,
        foodPaise,
        packagingFeePaise,
        basisPoints: commissionBasisPoints,
        commissionPaise,
        earningPaise: foodPaise + packagingFeePaise - commissionPaise,
        completedAt,
      },
    });
  }

  /** Whoever collects the order, did, or no longer has to because it stopped. */
  private async rider(tx: Tx, orderId: string): Promise<Listener[]> {
    const last = await tx.deliveryAssignment.findFirst({
      where: { orderId, status: { notIn: ['offered', 'declined', 'expired', 'released'] } },
      orderBy: { offeredAt: 'desc' },
      include: { partner: { select: { userId: true } } },
    });
    return last ? [{ userId: last.partner.userId, audience: 'delivery' }] : [];
  }

  /** Frees the delivery partner who was asked or on the way to collect it. */
  private async sendRiderAway(tx: Tx, { id: orderId, number }: OrderRow): Promise<void> {
    const open = { orderId, status: { in: ['offered' as const, 'accepted' as const] } };
    for (const { partnerUserId, wasAccepted } of await this.assignments.end(
      tx,
      open,
      'cancelled',
    )) {
      if (!wasAccepted) continue;
      const rider: Listener = { userId: partnerUserId, audience: 'delivery' };
      const values = { order: formatOrderNumber(number) };
      await this.notifications.add(tx, 'delivery_cancelled', values, rider, { orderId });
    }
  }

  /** Lets go of payments that did not happen, and sets aside what did to go back. */
  private async giveBack(tx: Tx, orderId: string): Promise<string[]> {
    await tx.payment.updateMany({
      where: { orderId, status: 'pending' },
      data: { status: 'cancelled' },
    });
    const attempts = await tx.paymentAttempt.findMany({
      where: { payment: { orderId }, status: 'captured' },
      include: { refunds: true },
    });
    const ids: string[] = [];
    for (const attempt of attempts) {
      const amountPaise = refundable(attempt);
      if (amountPaise <= 0) continue;
      const { id } = await tx.refund.create({
        data: { attemptId: attempt.id, amountPaise, reason: 'order_stopped' },
      });
      ids.push(id);
    }
    return ids;
  }
}

const EVENTS: Record<OrderStatus, LiveEventName | null> = {
  // Only its customer knows of it, and their page is waiting for the answer.
  awaiting_payment: null,
  placed: 'order.created',
  accepted: 'order.accepted',
  preparing: 'order.preparing',
  ready: 'order.ready',
  picked_up: 'order.picked_up',
  delivered: 'order.delivered',
  undelivered: 'order.undelivered',
  payment_failed: 'order.payment_failed',
  rejected: 'order.rejected',
  cancelled: 'order.cancelled',
};

type KindFor<A extends string> = {
  [K in NotificationKind]: K extends `${A}_${string}` ? K : never;
}[NotificationKind];

function newsForRestaurant(to: OrderStatus, actor: OrderActor): KindFor<'kitchen'> | null {
  if (to === 'placed') return 'kitchen_new_order';
  if (to === 'cancelled' && actor === 'customer') return 'kitchen_cancelled';
  if (to === 'cancelled' && actor === 'staff') return 'kitchen_cancelled_by_staff';
  if (to === 'rejected' && actor === 'system') return 'kitchen_missed';
  if (to === 'undelivered') return 'kitchen_undelivered';
  return null;
}

/** Leaves out what the customer did, or does not need to hear. */
function newsForCustomer(to: OrderStatus, actor: OrderActor): KindFor<'order'> | null {
  switch (to) {
    case 'accepted':
      return 'order_accepted';
    case 'picked_up':
      return 'order_on_its_way';
    case 'delivered':
      return 'order_delivered';
    case 'undelivered':
      return 'order_undelivered';
    case 'payment_failed':
      return 'order_unpaid';
    case 'rejected':
      return actor === 'system' ? 'order_unanswered' : 'order_turned_down';
    case 'cancelled':
      if (actor === 'customer') return null;
      return actor === 'staff' ? 'order_cancelled_by_staff' : 'order_cancelled';
    default:
      return null;
  }
}
