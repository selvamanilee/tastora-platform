import { HttpStatus, Injectable } from '@nestjs/common';
import {
  type AdminOrderListQuery,
  type FinishOrderInput,
  formatOrderNumber,
} from '@tastora/schemas';
import type { AdminOrder, AdminOrderSummary, Page } from '@tastora/types';
import { ApiException } from '../common/api-exception';
import { recordAudit } from '../common/audit';
import { inDays } from '../common/india';
import { PrismaService } from '../database/prisma.service';
import { AssignmentsService } from '../ordering/assignments.service';
import type { Prisma } from '../generated/prisma/client';
import { NotificationsService } from '../notifications/notifications.service';
import { lockOrder, OrderStatusService } from '../ordering/order-status.service';
import { RefundsService } from '../payments/refunds.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { notFound } from '../restaurants/restaurant-access.service';
import {
  inView,
  orderParts,
  summaryParts,
  toAdminOrder,
  toOrderSummary,
} from './admin-order-views';
import { ordersMatching } from './order-search';

type Tx = Prisma.TransactionClient;

/** What staff do with other people's orders. Everything here is recorded, with who and why. */
@Injectable()
export class AdminOrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly assignments: AssignmentsService,
    private readonly status: OrderStatusService,
    private readonly refunds: RefundsService,
    private readonly realtime: RealtimeGateway,
    private readonly notifications: NotificationsService,
  ) {}

  /** The latest first. Those under way come with the longest waiting first. */
  async list(query: AdminOrderListQuery): Promise<Page<AdminOrderSummary>> {
    const { view, status, from, to, search, page, pageSize } = query;
    const where: Prisma.OrderWhereInput = {
      AND: [
        inView(view),
        { status, createdAt: inDays({ from, to }) },
        search ? await ordersMatching(this.prisma, search) : {},
      ],
    };
    const direction = view === 'active' || view === 'late' ? 'asc' : 'desc';
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.order.findMany({
        where,
        include: summaryParts,
        orderBy: [{ createdAt: direction }, { id: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.order.count({ where }),
    ]);
    return { items: rows.map(toOrderSummary), page, pageSize, total };
  }

  async get(id: string): Promise<AdminOrder> {
    const row = await this.prisma.order.findUnique({ where: { id }, include: orderParts });
    if (!row) throw notFound('Order');
    return toAdminOrder(row);
  }

  /** Before it leaves the restaurant. The customer gets everything back. */
  async stop(actorId: string, id: string, reason: string): Promise<AdminOrder> {
    const refunds = await this.change(id, async (tx) => {
      const { status } = await tx.order.findUniqueOrThrow({ where: { id } });
      // Pressed twice, or stopped by someone else a moment ago.
      if (status === 'cancelled') return [];
      const sent = await this.status.move(tx, {
        orderId: id,
        to: 'cancelled',
        actor: 'staff',
        actorId,
      });
      await this.audit(tx, actorId, id, 'stopped', { reason });
      return sent;
    });
    for (const refund of refunds) await this.refunds.send(refund);
    return this.get(id);
  }

  /** Takes an order away from the partner who should collect it. Tastora then asks the next one. */
  async release(actorId: string, id: string, reason: string): Promise<AdminOrder> {
    await this.change(id, async (tx) => {
      const [released] = await this.assignments.end(
        tx,
        { orderId: id, status: 'accepted' },
        'released',
      );
      if (!released) {
        throw new ApiException(
          HttpStatus.CONFLICT,
          'NOT_ACCEPTED',
          'No partner is on the way to collect this order.',
        );
      }
      const { partnerId, order } = await tx.deliveryAssignment.findUniqueOrThrow({
        where: { id: released.id },
        include: { order: { select: { number: true } } },
      });
      await this.notifications.add(
        tx,
        'delivery_reassigned',
        { order: formatOrderNumber(order.number) },
        { userId: released.partnerUserId, audience: 'delivery' },
        { orderId: id },
      );
      await this.audit(tx, actorId, id, 'partner_released', {
        reason,
        partnerId,
      });
    });
    return this.get(id);
  }

  /** For an order that a partner collected, and then never said what became of it. */
  async finish(actorId: string, id: string, input: FinishOrderInput): Promise<AdminOrder> {
    const { outcome, payPartner, reason } = input;
    await this.change(id, async (tx) => {
      const { status } = await tx.order.findUniqueOrThrow({ where: { id } });
      const job = await tx.deliveryAssignment.findFirst({
        where: { orderId: id, status: 'picked_up' },
      });
      if (status !== 'picked_up' || !job) {
        throw new ApiException(
          HttpStatus.CONFLICT,
          'NOT_ON_THE_WAY',
          'Only an order that is on its way can be finished here.',
        );
      }
      const at = new Date();
      const cash = await tx.payment.findFirst({
        where: { orderId: id, provider: 'cash', status: 'pending' },
      });
      const isDelivered = outcome === 'delivered';
      if (cash) {
        await tx.payment.update({
          where: { id: cash.id },
          data: isDelivered ? { status: 'paid', paidAt: at } : { status: 'cancelled' },
        });
      }
      await tx.deliveryAssignment.update({
        where: { id: job.id },
        data: {
          status: outcome,
          endedAt: at,
          earnedPaise: payPartner ? job.payPaise : 0,
          // Delivered means paid for, so the partner has the cash.
          collectedPaise: isDelivered ? (cash?.amountPaise ?? 0) : 0,
        },
      });
      await this.status.move(tx, { orderId: id, to: outcome, actor: 'staff', actorId });
      await this.audit(tx, actorId, id, 'finished', { outcome, payPartner, reason });
    });
    this.realtime.stopTracking(id);
    return this.get(id);
  }

  private async change<T>(id: string, work: (tx: Tx) => Promise<T>): Promise<T> {
    if (!(await this.prisma.order.count({ where: { id } }))) throw notFound('Order');
    return this.prisma.$transaction(async (tx) => {
      await lockOrder(tx, id);
      return work(tx);
    });
  }

  private audit(
    tx: Tx,
    actorId: string,
    id: string,
    action: string,
    details: Prisma.InputJsonObject,
  ) {
    return recordAudit(tx, {
      actorId,
      action: `order.${action}`,
      entityType: 'order',
      entityId: id,
      details,
    });
  }
}
