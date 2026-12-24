import { Injectable } from '@nestjs/common';
import type { DayRange, FinanceReport } from '@tastora/types';
import { inDays } from '../common/india';
import { PrismaService } from '../database/prisma.service';
import { partnerBalances } from '../delivery/accounts.service';
import { Prisma } from '../generated/prisma/client';
import { closedOrders } from './closed-orders';

type Amount =
  | 'foodPaise'
  | 'discountPaise'
  | 'packagingFeePaise'
  | 'deliveryFeePaise'
  | 'platformFeePaise'
  | 'foodTaxPaise'
  | 'serviceTaxPaise'
  | 'totalPaise'
  | 'commissionPaise'
  | 'earningPaise'
  | 'onlinePaise'
  | 'cashPaise'
  | 'paidPaise'
  | 'refundedPaise'
  | 'gatewayFeePaise'
  | 'partnerPayPaise'
  | 'collectedPaise'
  | 'expectedCommissionPaise';
type Totals = Record<Amount, number> & { count: number };

const AMOUNTS = [
  'foodPaise',
  'discountPaise',
  'packagingFeePaise',
  'deliveryFeePaise',
  'platformFeePaise',
  'foodTaxPaise',
  'serviceTaxPaise',
  'totalPaise',
  'commissionPaise',
  'earningPaise',
  'onlinePaise',
  'cashPaise',
  'paidPaise',
  'refundedPaise',
  'gatewayFeePaise',
  'partnerPayPaise',
  'collectedPaise',
  'expectedCommissionPaise',
] as const satisfies readonly Amount[];

const NOTHING = Object.fromEntries([
  ['count', 0],
  ...AMOUNTS.map((name) => [name, 0]),
]) as unknown as Totals;

/** Where customers' money went, added up from the orders, payments and trips themselves. */
@Injectable()
export class FinanceService {
  constructor(private readonly prisma: PrismaService) {}

  async report({ from, to }: DayRange): Promise<FinanceReport> {
    const { delivered, undelivered, stopped } = await this.totals({ from, to });
    const all = (name: Amount) => delivered[name] + undelivered[name] + stopped[name];
    const adjustmentsPaise = await this.adjustments({ from, to });

    const receivedPaise = all('onlinePaise') + all('cashPaise');
    const refundsPaise = all('refundedPaise');
    const restaurantsPaise = delivered.earningPaise + adjustmentsPaise;
    const partnersPaise = all('partnerPayPaise');
    const taxPaise = delivered.foodTaxPaise + delivered.serviceTaxPaise;
    const gatewayPaise = all('gatewayFeePaise');
    const kept = (t: Totals) => t.onlinePaise + t.cashPaise - t.refundedPaise;

    return {
      from,
      to,
      orders: {
        delivered: delivered.count,
        undelivered: undelivered.count,
        stopped: stopped.count,
      },
      money: {
        receivedPaise,
        onlinePaise: all('onlinePaise'),
        cashPaise: all('cashPaise'),
        refundsPaise,
        restaurantsPaise,
        partnersPaise,
        taxPaise,
        gatewayPaise,
        tastoraPaise:
          receivedPaise - refundsPaise - restaurantsPaise - partnersPaise - taxPaise - gatewayPaise,
      },
      income: {
        commissionPaise: delivered.commissionPaise,
        deliveryFeesPaise: delivered.deliveryFeePaise,
        platformFeesPaise: delivered.platformFeePaise,
        discountsPaise: 0 - delivered.discountPaise,
        partnerPayPaise: 0 - partnersPaise,
        gatewayFeesPaise: 0 - gatewayPaise,
        // Refunds of delivered orders. Money that came twice and went back cancels out.
        refundsPaise: kept(delivered) - delivered.totalPaise,
        undeliveredPaise: kept(undelivered) + kept(stopped),
        adjustmentsPaise: 0 - adjustmentsPaise,
      },
      owed: await this.owed(),
      checks: [
        {
          check: 'bills_paid',
          expectedPaise: delivered.totalPaise,
          actualPaise: delivered.paidPaise,
        },
        {
          check: 'stopped_refunded',
          expectedPaise: stopped.onlinePaise,
          actualPaise: stopped.refundedPaise,
        },
        {
          check: 'cash_collected',
          expectedPaise: all('cashPaise'),
          actualPaise: all('collectedPaise'),
        },
        {
          check: 'commission_recorded',
          expectedPaise: delivered.expectedCommissionPaise,
          actualPaise: delivered.commissionPaise,
        },
        { check: 'settlements_add_up', ...(await this.settlements({ from, to })) },
      ],
    };
  }

  private async totals(range: DayRange) {
    const sums = Prisma.join(
      AMOUNTS.map((name) => {
        const column = Prisma.raw(`"${name}"`);
        return Prisma.sql`sum(${column})::float8 AS ${column}`;
      }),
    );
    const rows = await this.prisma.$queryRaw<(Totals & { ended: string })[]>`
      WITH closed AS (${closedOrders(range)})
      SELECT CASE WHEN status IN ('delivered', 'undelivered') THEN status ELSE 'stopped' END AS ended,
        count(*)::int AS count, ${sums}
      FROM (
        SELECT *, round("foodPaise"::numeric * "commissionBasisPoints" / 10000)
          AS "expectedCommissionPaise"
        FROM closed
      ) AS closed
      GROUP BY 1`;
    const of = (ended: string): Totals => rows.find((row) => row.ended === ended) ?? NOTHING;
    return {
      delivered: of('delivered'),
      undelivered: of('undelivered'),
      stopped: of('stopped'),
    };
  }

  private async adjustments(range: DayRange): Promise<number> {
    const { _sum } = await this.prisma.restaurantAdjustment.aggregate({
      where: { createdAt: inDays(range) },
      _sum: { amountPaise: true },
    });
    return _sum.amountPaise ?? 0;
  }

  private async settlements(range: DayRange) {
    const where = { createdAt: inDays(range), status: { not: 'cancelled' as const } };
    const [made, items] = await this.prisma.$transaction([
      this.prisma.settlement.aggregate({ where, _sum: { amountPaise: true } }),
      this.prisma.settlementItem.aggregate({
        where: { settlement: where },
        _sum: { amountPaise: true },
      }),
    ]);
    return {
      expectedPaise: items._sum.amountPaise ?? 0,
      actualPaise: made._sum.amountPaise ?? 0,
    };
  }

  private async owed(): Promise<FinanceReport['owed']> {
    const [row] = await this.prisma.$queryRaw<FinanceReport['owed'][]>`
      WITH balance AS (${partnerBalances}),
      pending AS (
        SELECT coalesce(sum(amount), 0)::float8 AS amount FROM settlements WHERE status = 'pending'
      )
      SELECT
        (SELECT coalesce(sum(c.earning_paise), 0)::float8 FROM commissions c
          WHERE NOT EXISTS (SELECT 1 FROM settlement_items i WHERE i.commission_id = c.id))
        + (SELECT coalesce(sum(a.amount_paise), 0)::float8 FROM restaurant_adjustments a
          WHERE NOT EXISTS (SELECT 1 FROM settlement_items i WHERE i.adjustment_id = a.id))
        + (SELECT amount FROM pending) AS "restaurantsPaise",
        (SELECT amount FROM pending) AS "settlementsPaise",
        coalesce(sum("balancePaise") FILTER (WHERE "balancePaise" > 0), 0) AS "partnersPaise",
        coalesce(0 - sum("balancePaise") FILTER (WHERE "balancePaise" < 0), 0) AS "cashHeldPaise"
      FROM balance`;
    return row!;
  }
}
