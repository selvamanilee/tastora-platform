import type { DayRange, OrderStatus } from '@tastora/types';
import { endOfDay, startOfDay } from '../common/india';
import { Prisma } from '../generated/prisma/client';

/** One order that ended, with every rupee that moved because of it. */
export interface ClosedOrder {
  number: number;
  status: OrderStatus;
  closedAt: Date;
  restaurantName: string;
  branchName: string;
  foodPaise: number;
  discountPaise: number;
  packagingFeePaise: number;
  deliveryFeePaise: number;
  platformFeePaise: number;
  foodTaxPaise: number;
  serviceTaxPaise: number;
  totalPaise: number;
  commissionBasisPoints: number;
  commissionPaise: number;
  earningPaise: number;
  onlinePaise: number;
  cashPaise: number;
  paidPaise: number;
  refundedPaise: number;
  gatewayFeePaise: number;
  partnerPayPaise: number;
  collectedPaise: number;
}

/**
 * Orders by the moment they ended, which happens once. So each rupee belongs to one day, and the
 * days of a month add up to the month. The report and its download both read this.
 */
export const closedOrders = ({ from, to }: DayRange) => Prisma.sql`
  SELECT o.number, o.status::text AS status, h.at AS "closedAt",
    o.restaurant_name AS "restaurantName", o.branch_name AS "branchName",
    o.subtotal_paise AS "foodPaise", o.discount_paise AS "discountPaise",
    o.packaging_fee_paise AS "packagingFeePaise", o.delivery_fee_paise AS "deliveryFeePaise",
    o.platform_fee_paise AS "platformFeePaise", o.food_tax_paise AS "foodTaxPaise",
    o.service_tax_paise AS "serviceTaxPaise", o.total_paise AS "totalPaise",
    o.commission_basis_points AS "commissionBasisPoints",
    coalesce(c.commission_amount, 0) AS "commissionPaise",
    coalesce(c.earning_paise, 0) AS "earningPaise",
    online.taken AS "onlinePaise", paid.cash AS "cashPaise", paid.total AS "paidPaise",
    online.refunded AS "refundedPaise", online.fees AS "gatewayFeePaise",
    trip.earned AS "partnerPayPaise", trip.collected AS "collectedPaise"
  FROM order_status_history h
  JOIN orders o ON o.id = h.order_id
  LEFT JOIN commissions c ON c.order_id = o.id
  CROSS JOIN LATERAL (
    SELECT coalesce(sum(amount_paise), 0)::float8 AS total,
      coalesce(sum(amount_paise) FILTER (WHERE provider = 'cash'), 0)::float8 AS cash
    FROM payments WHERE order_id = o.id AND status = 'paid'
  ) AS paid
  CROSS JOIN LATERAL (
    SELECT coalesce(sum(a.amount_paise), 0)::float8 AS taken,
      coalesce(sum(a.fee_paise), 0)::float8 AS fees,
      coalesce(sum(r.amount), 0)::float8 AS refunded
    FROM payments p
    JOIN payment_attempts a ON a.payment_id = p.id AND a.status = 'captured'
    CROSS JOIN LATERAL (
      SELECT sum(amount_paise) AS amount FROM refunds
      WHERE attempt_id = a.id AND status <> 'failed'
    ) AS r
    WHERE p.order_id = o.id
  ) AS online
  CROSS JOIN LATERAL (
    SELECT coalesce(sum(earned_paise), 0)::float8 AS earned,
      coalesce(sum(collected_paise), 0)::float8 AS collected
    FROM delivery_assignments WHERE order_id = o.id
  ) AS trip
  WHERE h.status IN ('delivered', 'undelivered', 'rejected', 'cancelled', 'payment_failed')
    AND h.at >= ${startOfDay(from)} AND h.at < ${endOfDay(to)}`;
