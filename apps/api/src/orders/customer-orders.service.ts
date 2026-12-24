import { Injectable } from '@nestjs/common';
import type { Order, OrderEvent, Reordered } from '@tastora/types';
import { PrismaService } from '../database/prisma.service';
import { CartService } from '../ordering/cart.service';
import { OrderStatusService } from '../ordering/order-status.service';
import { OrderViewsService } from '../ordering/order-views.service';
import { RefundsService } from '../payments/refunds.service';
import { notFound } from '../restaurants/restaurant-access.service';

/** What customers do with orders they have made. */
@Injectable()
export class CustomerOrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly status: OrderStatusService,
    private readonly refunds: RefundsService,
    private readonly views: OrderViewsService,
    private readonly carts: CartService,
  ) {}

  async timeline(customerId: string, id: string): Promise<OrderEvent[]> {
    return (await this.views.get(customerId, id)).timeline;
  }

  async cancel(customerId: string, id: string): Promise<Order> {
    await this.checkOwn(customerId, id);
    const refunds = await this.prisma.$transaction((tx) =>
      this.status.move(tx, {
        orderId: id,
        to: 'cancelled',
        actor: 'customer',
        actorId: customerId,
      }),
    );
    for (const refund of refunds) await this.refunds.send(refund);
    return this.views.get(customerId, id);
  }

  async reorder(customerId: string, id: string, replace: boolean): Promise<Reordered> {
    const order = await this.prisma.order.findFirst({
      where: { id, customerId },
      include: { items: { orderBy: { position: 'asc' }, include: { addons: true } } },
    });
    if (!order) throw notFound('Order');
    return this.carts.refill(customerId, order, replace);
  }

  private async checkOwn(customerId: string, id: string): Promise<void> {
    if (!(await this.prisma.order.count({ where: { id, customerId } }))) throw notFound('Order');
  }
}
