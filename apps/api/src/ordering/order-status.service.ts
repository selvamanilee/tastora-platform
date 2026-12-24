import { HttpStatus, Injectable } from '@nestjs/common';
import { formatOrderNumber } from '@tastora/schemas';
import type { OrderActor, OrderStatus, OrderStopReason } from '@tastora/types';
import { ApiException } from '../common/api-exception';
import type { Order as OrderRow, Prisma } from '../generated/prisma/client';
import { NotificationsService } from '../notifications/notifications.service';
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
  constructor(private readonly notifications: NotificationsService) {}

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
    const ownerId = order.branch.restaurant.ownerId;
    // Nobody at the restaurant knows of an order that was never placed.
    const forRestaurant =
      order.placedAt || to === 'placed' ? newsForRestaurant(order, to, actor) : null;
    const forCustomer = newsForCustomer(order, to, actor);
    if (forRestaurant) {
      await this.notifications.add(tx, {
        userId: ownerId,
        audience: 'partner',
        orderId,
        message: forRestaurant,
      });
    }
    if (forCustomer) {
      await this.notifications.add(tx, {
        userId: order.customerId,
        audience: 'customer',
        orderId,
        message: forCustomer,
      });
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

  /** Frees the delivery partner who was asked or on the way to collect it. */
  private async sendRiderAway(tx: Tx, { id, number }: OrderRow): Promise<void> {
    const open = await tx.deliveryAssignment.findFirst({
      where: { orderId: id, status: { in: ['offered', 'accepted'] } },
      include: { partner: { select: { userId: true } } },
    });
    if (!open) return;
    await tx.deliveryAssignment.update({
      where: { id: open.id },
      data: { status: 'cancelled', endedAt: new Date() },
    });
    if (open.status !== 'accepted') return;
    await this.notifications.add(tx, {
      userId: open.partner.userId,
      audience: 'delivery',
      orderId: id,
      message: `Order ${formatOrderNumber(number)} was cancelled. You don’t need to collect it.`,
    });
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

type Named = Pick<OrderRow, 'number' | 'restaurantName' | 'branchName'>;

function newsForRestaurant(order: Named, to: OrderStatus, actor: OrderActor): string | null {
  const name = `Order ${formatOrderNumber(order.number)}`;
  if (to === 'placed') return `${name} is new at ${order.branchName}.`;
  if (to === 'cancelled' && actor === 'customer') return `${name} was cancelled by the customer.`;
  if (to === 'cancelled' && actor === 'staff') return `${name} was cancelled by Tastora.`;
  if (to === 'rejected' && actor === 'system') {
    return `${name} was turned down because nobody answered in time.`;
  }
  if (to === 'undelivered') return `${name} couldn’t be delivered to the customer.`;
  return null;
}

/** Leaves out what the customer did, or does not need to hear. */
function newsForCustomer(
  { restaurantName }: Named,
  to: OrderStatus,
  actor: OrderActor,
): string | null {
  switch (to) {
    case 'accepted':
      return `${restaurantName} accepted your order.`;
    case 'picked_up':
      return `Your order from ${restaurantName} is on its way.`;
    case 'delivered':
      return `Your order from ${restaurantName} was delivered.`;
    case 'undelivered':
      return `Your order from ${restaurantName} couldn’t be delivered.`;
    case 'payment_failed':
      return `Your order from ${restaurantName} was cancelled because it wasn’t paid in time.`;
    case 'rejected':
      return actor === 'system'
        ? `${restaurantName} didn’t answer in time, so we cancelled your order.`
        : `${restaurantName} couldn’t take your order.`;
    case 'cancelled':
      if (actor === 'customer') return null;
      return actor === 'staff'
        ? `We cancelled your order from ${restaurantName}.`
        : `${restaurantName} had to cancel your order.`;
    default:
      return null;
  }
}
