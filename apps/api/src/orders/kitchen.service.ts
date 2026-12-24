import { Injectable } from '@nestjs/common';
import type { RestaurantOrderListQuery } from '@tastora/schemas';
import {
  KITCHEN_STATUSES,
  type KitchenStep,
  type Page,
  type RestaurantOrder,
  type RestaurantReason,
} from '@tastora/types';
import { PrismaService } from '../database/prisma.service';
import type { Prisma } from '../generated/prisma/client';
import { answerBy } from '../ordering/order-moves';
import { taken, toRider } from '../delivery/views';
import { type Move, OrderStatusService } from '../ordering/order-status.service';
import { lineParts, toLines, toTimeline } from '../ordering/order-views.service';
import { RefundsService } from '../payments/refunds.service';
import { notFound, RestaurantAccessService } from '../restaurants/restaurant-access.service';

const orderParts = {
  ...lineParts,
  deliveries: taken,
} satisfies Prisma.OrderInclude;
type Row = Prisma.OrderGetPayload<{ include: typeof orderParts }>;

/** The orders of the signed-in owner's restaurant, once they are placed. */
@Injectable()
export class KitchenService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: RestaurantAccessService,
    private readonly status: OrderStatusService,
    private readonly refunds: RefundsService,
  ) {}

  async list(ownerId: string, query: RestaurantOrderListQuery): Promise<Page<RestaurantOrder>> {
    const { stage, branchId, page, pageSize } = query;
    const active = [...KITCHEN_STATUSES];
    const where: Prisma.OrderWhereInput = {
      ...(await this.own(ownerId)),
      branchId,
      status: stage === 'active' ? { in: active } : { notIn: active },
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.order.findMany({
        where,
        include: orderParts,
        orderBy: [{ placedAt: stage === 'active' ? 'asc' : 'desc' }, { id: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.order.count({ where }),
    ]);
    return { items: rows.map(toRestaurantOrder), page, pageSize, total };
  }

  async get(ownerId: string, id: string): Promise<RestaurantOrder> {
    const row = await this.prisma.order.findFirst({
      where: { id, ...(await this.own(ownerId)) },
      include: orderParts,
    });
    if (!row) throw notFound('Order');
    return toRestaurantOrder(row);
  }

  accept(ownerId: string, id: string, prepMinutes: number): Promise<RestaurantOrder> {
    const readyBy = new Date(Date.now() + prepMinutes * 60_000);
    return this.move(ownerId, { orderId: id, to: 'accepted', readyBy });
  }

  reject(ownerId: string, id: string, reason: RestaurantReason): Promise<RestaurantOrder> {
    return this.move(ownerId, { orderId: id, to: 'rejected', reason });
  }

  advance(ownerId: string, id: string, to: KitchenStep): Promise<RestaurantOrder> {
    return this.move(ownerId, { orderId: id, to });
  }

  /** For an order that was accepted. */
  cancel(ownerId: string, id: string, reason: RestaurantReason): Promise<RestaurantOrder> {
    return this.move(ownerId, { orderId: id, to: 'cancelled', reason });
  }

  private async move(ownerId: string, move: Omit<Move, 'actor'>): Promise<RestaurantOrder> {
    await this.get(ownerId, move.orderId);
    const refunds = await this.prisma.$transaction((tx) =>
      this.status.move(tx, { ...move, actor: 'restaurant', actorId: ownerId }),
    );
    for (const refund of refunds) await this.refunds.send(refund);
    return this.get(ownerId, move.orderId);
  }

  /** Orders that were never placed stay the customer's business. */
  private async own(ownerId: string) {
    return {
      branch: { restaurantId: await this.access.idFor(ownerId) },
      placedAt: { not: null },
    } satisfies Prisma.OrderWhereInput;
  }
}

const toRestaurantOrder = (row: Row): RestaurantOrder => ({
  id: row.id,
  number: row.number,
  status: row.status,
  branchId: row.branchId,
  branchName: row.branchName,
  // Enough to call out at the counter.
  customerName: row.contactName?.trim().split(/\s+/)[0] || null,
  placedAt: row.placedAt!.toISOString(),
  answerBy: answerBy(row)?.toISOString() ?? null,
  readyBy: row.readyBy?.toISOString() ?? null,
  lines: toLines(row),
  foodPaise: row.subtotalPaise,
  timeline: toTimeline(row).filter(({ status }) => status !== 'awaiting_payment'),
  rider: row.deliveries[0] ? toRider(row.deliveries[0]) : null,
});
