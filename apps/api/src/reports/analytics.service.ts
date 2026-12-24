import { Injectable } from '@nestjs/common';
import type {
  Activity,
  Analytics,
  CurrentUser,
  Dashboard,
  DayActivity,
  DayRange,
  Permission,
  RestaurantAnalytics,
  WorkKind,
} from '@tastora/types';
import { dayInIndia, daysBetween, endOfDay, inDays, startOfDay } from '../common/india';
import { PrismaService } from '../database/prisma.service';
import { servingRestaurants } from '../discovery/service-area';
import { Prisma } from '../generated/prisma/client';
import { STOPPED_STATUSES } from '../ordering/order-moves';
import { inView } from '../orders/admin-order-views';

const TOP = 10;
const DAY_MS = 24 * 60 * 60_000;

/** The day in India of a moment, in the database. */
const day = (column: Prisma.Sql) =>
  Prisma.sql`to_char(${column} AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD')`;

/** How busy Tastora is. */
@Injectable()
export class AnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Each part needs the permission of the page behind it. */
  async dashboard({ permissions }: CurrentUser): Promise<Dashboard> {
    const may = (permission: Permission) => permissions.includes(permission);
    const today = dayInIndia(new Date());
    const yesterday = dayInIndia(new Date(Date.now() - DAY_MS));
    const [before, now] = may('reports:read')
      ? await this.activity({ from: yesterday, to: today })
      : [null, null];
    return {
      work: await this.work(may),
      now: may('orders:read') ? await this.now() : null,
      today: now && toActivity(now),
      yesterday: before && toActivity(before),
    };
  }

  private async work(may: (permission: Permission) => boolean): Promise<Dashboard['work']> {
    const { restaurant, deliveryPartner, order, supportTicket, refund, settlement } = this.prisma;
    const counts: [WorkKind, Permission, () => Promise<number>][] = [
      [
        'restaurants_in_review',
        'restaurants:read',
        () => restaurant.count({ where: { status: 'in_review' } }),
      ],
      [
        'partners_in_review',
        'delivery-partners:read',
        () => deliveryPartner.count({ where: { status: 'in_review' } }),
      ],
      ['orders_late', 'orders:read', () => order.count({ where: inView('late') })],
      ['orders_undelivered', 'orders:read', () => order.count({ where: inView('undelivered') })],
      ['tickets_open', 'support:work', () => supportTicket.count({ where: { status: 'open' } })],
      ['refunds_failed', 'payments:read', () => refund.count({ where: { status: 'failed' } })],
      [
        'settlements_pending',
        'settlements:read',
        () => settlement.count({ where: { status: 'pending' } }),
      ],
    ];
    return Promise.all(
      counts
        .filter(([, permission]) => may(permission))
        .map(async ([kind, , count]) => ({ kind, count: await count() })),
    );
  }

  private async now(): Promise<Dashboard['now']> {
    const [activeOrders, partnersOnline, [open]] = await Promise.all([
      this.prisma.order.count({ where: inView('active') }),
      this.prisma.deliveryPartner.count({ where: { isOnline: true, status: 'approved' } }),
      this.prisma.$queryRaw<{ count: number }[]>`
        ${servingRestaurants({})} SELECT count(*)::int AS count FROM serving WHERE "isOpen"`,
    ]);
    return { activeOrders, partnersOnline, restaurantsOpen: open!.count };
  }

  /** One entry for each day, also for days when nothing happened. */
  private async activity(range: DayRange): Promise<DayActivity[]> {
    const [from, to] = [startOfDay(range.from), endOfDay(range.to)];
    const rows = await this.prisma.$queryRaw<DayActivity[]>`
      SELECT day, sum(placed)::int AS placed, sum(delivered)::int AS delivered,
        sum(sales)::float8 AS "salesPaise"
      FROM (
        SELECT ${day(Prisma.sql`placed_at`)} AS day, 1 AS placed, 0 AS delivered, 0 AS sales
        FROM orders WHERE placed_at >= ${from} AND placed_at < ${to}
        UNION ALL
        SELECT ${day(Prisma.sql`c.completed_at`)}, 0, 1, o.total_paise
        FROM commissions c JOIN orders o ON o.id = c.order_id
        WHERE c.completed_at >= ${from} AND c.completed_at < ${to}
      ) AS events
      GROUP BY day`;
    return daysBetween(range.from, range.to).map(
      (name) =>
        rows.find((row) => row.day === name) ?? {
          day: name,
          placed: 0,
          delivered: 0,
          salesPaise: 0,
        },
    );
  }

  async analytics(range: DayRange): Promise<Analytics> {
    const [from, to] = [startOfDay(range.from), endOfDay(range.to)];
    const outcomes = await this.prisma.order.groupBy({
      by: ['status'],
      where: { placedAt: inDays(range) },
      _count: true,
      orderBy: { status: 'asc' },
    });
    const [people] = await this.prisma.$queryRaw<
      Pick<Analytics, 'newCustomers' | 'activeCustomers' | 'averageMinutes'>[]
    >`
      SELECT
        (SELECT count(*)::int FROM users u
          WHERE u.created_at >= ${from} AND u.created_at < ${to}
            AND EXISTS (SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id
                        WHERE ur.user_id = u.id AND r.name = 'customer')) AS "newCustomers",
        count(DISTINCT o.customer_id)::int AS "activeCustomers",
        round(avg(extract(epoch FROM c.completed_at - o.placed_at)) / 60)::int AS "averageMinutes"
      FROM commissions c JOIN orders o ON o.id = c.order_id
      WHERE c.completed_at >= ${from} AND c.completed_at < ${to}`;
    const topRestaurants = await this.prisma.$queryRaw<Analytics['topRestaurants']>`
      SELECT r.id, r.name, count(*)::int AS delivered, sum(o.total_paise)::float8 AS "salesPaise"
      FROM commissions c
      JOIN orders o ON o.id = c.order_id
      JOIN restaurants r ON r.id = c.restaurant_id
      WHERE c.completed_at >= ${from} AND c.completed_at < ${to}
      GROUP BY r.id
      ORDER BY "salesPaise" DESC, r.id
      LIMIT ${TOP}`;
    return {
      ...range,
      days: await this.activity(range),
      outcomes: outcomes.map(({ status, _count }) => ({ status, count: _count })),
      ...people!,
      topRestaurants,
    };
  }

  /** For the owner of one restaurant. */
  async restaurant(restaurantId: string, range: DayRange): Promise<RestaurantAnalytics> {
    const [from, to] = [startOfDay(range.from), endOfDay(range.to)];
    const rows = await this.prisma.$queryRaw<
      {
        day: string;
        delivered: number;
        foodPaise: number;
        packagingFeePaise: number;
        commissionPaise: number;
      }[]
    >`
      SELECT ${day(Prisma.sql`completed_at`)} AS day, count(*)::int AS delivered,
        sum(food_paise)::float8 AS "foodPaise",
        sum(packaging_fee_paise)::float8 AS "packagingFeePaise",
        sum(commission_amount)::float8 AS "commissionPaise"
      FROM commissions
      WHERE restaurant_id = ${restaurantId}::uuid
        AND completed_at >= ${from} AND completed_at < ${to}
      GROUP BY 1`;
    const stopped = await this.prisma.order.count({
      where: {
        branch: { restaurantId },
        placedAt: inDays(range),
        status: { in: [...STOPPED_STATUSES] },
        // Turning one down by not answering counts too. A customer who cancels does not.
        history: {
          some: {
            status: { in: ['rejected', 'cancelled'] },
            actor: { in: ['restaurant', 'system'] },
          },
        },
      },
    });
    const { _sum } = await this.prisma.restaurantAdjustment.aggregate({
      where: { restaurantId, createdAt: inDays(range) },
      _sum: { amountPaise: true },
    });
    const topDishes = await this.prisma.$queryRaw<RestaurantAnalytics['topDishes']>`
      SELECT (array_agg(i.name ORDER BY c.completed_at DESC))[1] AS name,
        sum(i.quantity)::int AS quantity, sum(i.total_paise)::float8 AS "salesPaise"
      FROM commissions c JOIN order_items i ON i.order_id = c.order_id
      WHERE c.restaurant_id = ${restaurantId}::uuid
        AND c.completed_at >= ${from} AND c.completed_at < ${to}
      GROUP BY i.food_item_id
      ORDER BY quantity DESC, i.food_item_id
      LIMIT ${TOP}`;

    const sum = (name: 'delivered' | 'foodPaise' | 'packagingFeePaise' | 'commissionPaise') =>
      rows.reduce((total, row) => total + row[name], 0);
    const adjustmentsPaise = _sum.amountPaise ?? 0;
    const [foodPaise, packagingFeePaise, commissionPaise] = [
      sum('foodPaise'),
      sum('packagingFeePaise'),
      sum('commissionPaise'),
    ];
    return {
      ...range,
      days: daysBetween(range.from, range.to).map((name) => {
        const row = rows.find((candidate) => candidate.day === name);
        return { day: name, delivered: row?.delivered ?? 0, foodPaise: row?.foodPaise ?? 0 };
      }),
      delivered: sum('delivered'),
      stopped,
      foodPaise,
      packagingFeePaise,
      commissionPaise,
      adjustmentsPaise,
      earningPaise: foodPaise + packagingFeePaise - commissionPaise + adjustmentsPaise,
      topDishes,
    };
  }
}

const toActivity = ({ placed, delivered, salesPaise }: DayActivity): Activity => ({
  placed,
  delivered,
  salesPaise,
});
