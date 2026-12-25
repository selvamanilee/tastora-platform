import { HttpStatus, Injectable } from '@nestjs/common';
import type {
  AdjustmentInput,
  CommissionListQuery,
  CreateSettlementsInput,
  SettlementListQuery,
} from '@tastora/schemas';
import type {
  Adjustment,
  CommissionRecord,
  Page,
  RestaurantAccount,
  RestaurantDue,
  Settlement,
  SettlementSummary,
} from '@tastora/types';
import { ApiException } from '../common/api-exception';
import { recordAudit } from '../common/audit';
import { dayInIndia, endOfDay, inDays } from '../common/india';
import { containing } from '../common/search';
import { PrismaService } from '../database/prisma.service';
import type { Prisma } from '../generated/prisma/client';
import { CommissionService } from '../ordering/commission.service';
import { toAdjustment } from '../orders/admin-order-views';
import { ordersMatching } from '../orders/order-search';
import { lockStatus, notFound } from '../restaurants/restaurant-access.service';

type Tx = Prisma.TransactionClient;

const conflict = (code: string, message: string) =>
  new ApiException(HttpStatus.CONFLICT, code, message);

const summaryParts = {
  restaurant: { select: { name: true } },
} satisfies Prisma.SettlementInclude;
type SummaryRow = Prisma.SettlementGetPayload<{ include: typeof summaryParts }>;

const hasOpenQuestion = {
  tickets: { some: { status: { not: 'resolved' } } },
} satisfies Prisma.OrderWhereInput;

/** Earnings of delivered orders that no settlement has yet, up to and including a day. */
const waiting = (until: string) =>
  ({ item: null, completedAt: { lt: endOfDay(until) } }) satisfies Prisma.CommissionWhereInput;

/** Those that can be paid: the customer has paid, and nobody waits for an answer about them. */
const payable = (until: string): Prisma.CommissionWhereInput => ({
  ...waiting(until),
  order: {
    status: 'delivered',
    NOT: hasOpenQuestion,
    // Nothing had to be paid when a coupon covered it all.
    OR: [{ payments: { some: { status: 'paid' } } }, { totalPaise: 0 }],
  },
});

/** Pays restaurants what their delivered orders earned. */
@Injectable()
export class SettlementsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly rates: CommissionService,
  ) {}

  /** The latest first. */
  async listCommissions(query: CommissionListQuery): Promise<Page<CommissionRecord>> {
    const { search, from, to, page, pageSize } = query;
    const where: Prisma.CommissionWhereInput = {
      completedAt: inDays({ from, to }),
      ...(search && { order: await ordersMatching(this.prisma, search) }),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.commission.findMany({
        where,
        include: { item: true, order: { select: { number: true, restaurantName: true } } },
        orderBy: [{ completedAt: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.commission.count({ where }),
    ]);
    const items = rows.map((row) => ({
      id: row.id,
      orderId: row.orderId,
      orderNumber: row.order.number,
      restaurantName: row.order.restaurantName,
      completedAt: row.completedAt.toISOString(),
      foodPaise: row.foodPaise,
      packagingFeePaise: row.packagingFeePaise,
      basisPoints: row.basisPoints,
      commissionPaise: row.commissionPaise,
      earningPaise: row.earningPaise,
      isSettled: row.item !== null,
    }));
    return { items, page, pageSize, total };
  }

  /** Every restaurant with something that no settlement has yet, the largest amount first. */
  async due(until: string): Promise<RestaurantDue[]> {
    checkIsOver(until);
    const earnings = await this.prisma.commission.groupBy({
      by: ['restaurantId'],
      where: payable(until),
      _sum: { earningPaise: true },
      _count: true,
    });
    const held = await this.prisma.commission.groupBy({
      by: ['restaurantId'],
      where: { ...waiting(until), order: hasOpenQuestion },
      _count: true,
    });
    const adjustments = await this.prisma.restaurantAdjustment.groupBy({
      by: ['restaurantId'],
      where: { item: null, createdAt: { lt: endOfDay(until) } },
      _sum: { amountPaise: true },
    });
    const ids = [...earnings, ...held, ...adjustments].map(({ restaurantId }) => restaurantId);
    const restaurants = await this.prisma.restaurant.findMany({
      where: { id: { in: ids } },
      select: { id: true, name: true },
    });
    const of = <T extends { restaurantId: string }>(rows: T[], id: string) =>
      rows.find((row) => row.restaurantId === id);
    return restaurants
      .map(({ id, name }) => {
        const earned = of(earnings, id);
        const earningPaise = earned?._sum.earningPaise ?? 0;
        const adjustmentsPaise = of(adjustments, id)?._sum.amountPaise ?? 0;
        return {
          restaurantId: id,
          restaurantName: name,
          orderCount: earned?._count ?? 0,
          earningPaise,
          adjustmentsPaise,
          heldCount: of(held, id)?._count ?? 0,
          amountPaise: earningPaise + adjustmentsPaise,
        };
      })
      .sort((a, b) => b.amountPaise - a.amountPaise || (a.restaurantId < b.restaurantId ? -1 : 1));
  }

  /** One for each restaurant that is owed something. All of them, or none when one fails. */
  async create(actorId: string, input: CreateSettlementsInput): Promise<SettlementSummary[]> {
    const { until } = input;
    checkIsOver(until);
    return this.prisma.$transaction(
      async (tx) => {
        const made: SettlementSummary[] = [];
        // In one order everywhere, so that two people cannot wait for each other.
        for (const restaurantId of [...new Set(input.restaurantIds)].sort()) {
          const row = await this.createOne(tx, actorId, restaurantId, until);
          if (row) made.push(toSummary(row));
        }
        if (made.length === 0) {
          throw conflict('NOTHING_DUE', 'There is nothing to pay any more. Reload to see why.');
        }
        return made;
      },
      { timeout: 60_000 },
    );
  }

  private async createOne(
    tx: Tx,
    actorId: string,
    restaurantId: string,
    until: string,
  ): Promise<SummaryRow | null> {
    // Two people cannot pay the same orders: the second finds nothing left.
    await lockStatus(tx, restaurantId);
    const commissions = await tx.commission.findMany({
      where: { ...payable(until), restaurantId },
      select: { id: true, earningPaise: true },
    });
    const adjustments = await tx.restaurantAdjustment.findMany({
      where: { restaurantId, item: null, createdAt: { lt: endOfDay(until) } },
      select: { id: true, amountPaise: true },
    });
    const items = [
      ...commissions.map((row) => ({ commissionId: row.id, amountPaise: row.earningPaise })),
      ...adjustments.map((row) => ({ adjustmentId: row.id, amountPaise: row.amountPaise })),
    ];
    const amountPaise = items.reduce((sum, item) => sum + item.amountPaise, 0);
    // What a restaurant owes waits for its next earnings.
    if (amountPaise <= 0) return null;
    const row = await tx.settlement.create({
      data: {
        restaurantId,
        amountPaise,
        orderCount: commissions.length,
        until: new Date(until),
        createdById: actorId,
        items: { createMany: { data: items } },
      },
      include: summaryParts,
    });
    await this.audit(tx, actorId, row.id, 'created', { restaurantId, amountPaise, until });
    return row;
  }

  /** The latest first. */
  async list(
    query: SettlementListQuery,
    only: Prisma.SettlementWhereInput = {},
  ): Promise<Page<SettlementSummary>> {
    const { status, search, page, pageSize } = query;
    const where: Prisma.SettlementWhereInput = {
      AND: [
        only,
        {
          status,
          ...(search && {
            OR: [{ restaurant: { name: containing(search) } }, { reference: containing(search) }],
          }),
        },
      ],
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.settlement.findMany({
        where,
        include: summaryParts,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.settlement.count({ where }),
    ]);
    return { items: rows.map(toSummary), page, pageSize, total };
  }

  async get(id: string, only: Prisma.SettlementWhereInput = {}): Promise<Settlement> {
    const row = await this.prisma.settlement.findFirst({
      where: { AND: [{ id }, only] },
      include: {
        ...summaryParts,
        items: {
          include: {
            commission: { include: { order: { select: { number: true } } } },
            adjustment: true,
          },
        },
      },
    });
    if (!row) throw notFound('Settlement');
    const byDate = (a: string, b: string) => (a < b ? -1 : 1);
    return {
      ...toSummary(row),
      orders: row.items
        .flatMap(({ commission, amountPaise }) =>
          commission
            ? [
                {
                  number: commission.order.number,
                  completedAt: commission.completedAt.toISOString(),
                  foodPaise: commission.foodPaise,
                  packagingFeePaise: commission.packagingFeePaise,
                  commissionPaise: commission.commissionPaise,
                  amountPaise,
                },
              ]
            : [],
        )
        .sort((a, b) => byDate(a.completedAt, b.completedAt)),
      adjustments: row.items
        .flatMap(({ adjustment }) => (adjustment ? [toAdjustment(adjustment)] : []))
        .sort((a, b) => byDate(a.createdAt, b.createdAt)),
    };
  }

  /** The money leaves through the bank. This records that it did. */
  async pay(actorId: string, id: string, reference: string): Promise<Settlement> {
    await this.prisma.$transaction(async (tx) => {
      await this.close(tx, id, { status: 'paid', reference, closedById: actorId });
      await this.audit(tx, actorId, id, 'paid', { reference });
    });
    return this.get(id);
  }

  /** Gives up a settlement that was not paid. What it covered goes into the next one. */
  async cancel(actorId: string, id: string, reason: string): Promise<Settlement> {
    await this.prisma.$transaction(async (tx) => {
      await this.close(tx, id, { status: 'cancelled', closedById: actorId });
      await tx.settlementItem.deleteMany({ where: { settlementId: id } });
      await this.audit(tx, actorId, id, 'cancelled', { reason });
    });
    return this.get(id);
  }

  private async close(
    tx: Tx,
    id: string,
    data: Prisma.SettlementUncheckedUpdateManyInput,
  ): Promise<void> {
    const { count } = await tx.settlement.updateMany({
      where: { id, status: 'pending' },
      data: { ...data, closedAt: new Date() },
    });
    if (count) return;
    if (!(await tx.settlement.count({ where: { id } }))) throw notFound('Settlement');
    throw conflict('SETTLEMENT_CLOSED', 'This settlement was already paid or cancelled.');
  }

  /** Sending the same id again changes nothing. */
  async adjust(actorId: string, restaurantId: string, input: AdjustmentInput): Promise<Adjustment> {
    const { id, orderId, amountPaise, note } = input;
    return this.prisma.$transaction(async (tx) => {
      await lockStatus(tx, restaurantId);
      const existing = await tx.restaurantAdjustment.findUnique({ where: { id } });
      if (existing) {
        if (existing.restaurantId === restaurantId && existing.amountPaise === amountPaise) {
          return toAdjustment(existing);
        }
        throw conflict('ADJUSTMENT_EXISTS', 'This was already saved with other details.');
      }
      if (orderId) {
        const isTheirs = await tx.order.count({
          where: { id: orderId, branch: { restaurantId } },
        });
        if (!isTheirs) throw notFound('Order');
      }
      const row = await tx.restaurantAdjustment.create({
        data: { id, restaurantId, orderId, amountPaise, note, createdById: actorId },
      });
      await recordAudit(tx, {
        actorId,
        action: 'restaurant.adjusted',
        entityType: 'restaurant',
        entityId: restaurantId,
        details: { adjustmentId: id, amountPaise, note, ...(orderId && { orderId }) },
      });
      return toAdjustment(row);
    });
  }

  async account(restaurantId: string): Promise<RestaurantAccount> {
    const [earned, adjusted] = [
      await this.prisma.commission.aggregate({
        where: { restaurantId, item: null },
        _sum: { earningPaise: true },
      }),
      await this.prisma.restaurantAdjustment.aggregate({
        where: { restaurantId, item: null },
        _sum: { amountPaise: true },
      }),
    ];
    return {
      unsettledPaise: (earned._sum.earningPaise ?? 0) + (adjusted._sum.amountPaise ?? 0),
      basisPoints: await this.rates.rateFor(this.prisma, restaurantId),
    };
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
      action: `settlement.${action}`,
      entityType: 'settlement',
      entityId: id,
      details,
    });
  }
}

/** Orders of today can still be complained about, and more are on their way. */
function checkIsOver(until: string): void {
  if (until < dayInIndia(new Date())) return;
  throw new ApiException(
    HttpStatus.BAD_REQUEST,
    'DAY_NOT_OVER',
    'Choose a day that is over: yesterday or earlier.',
  );
}

const toSummary = (row: SummaryRow): SettlementSummary => ({
  id: row.id,
  restaurantName: row.restaurant.name,
  status: row.status,
  amountPaise: row.amountPaise,
  orderCount: row.orderCount,
  until: row.until.toISOString().slice(0, 10),
  reference: row.reference,
  createdAt: row.createdAt.toISOString(),
  closedAt: row.closedAt?.toISOString() ?? null,
});
