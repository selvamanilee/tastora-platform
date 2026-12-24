import {
  type AdminOrder,
  type AdminOrderSummary,
  type Bill,
  type OrderView,
  type PaymentProvider,
} from '@tastora/types';
import { taken } from '../delivery/views';
import type { OrderStatus, Prisma } from '../generated/prisma/client';
import { canMove } from '../ordering/order-moves';
import { lineParts, toLines, toTimeline } from '../ordering/order-views.service';

const HOUR_MS = 60 * 60_000;
const DAY_MS = 24 * HOUR_MS;

const ACTIVE: OrderStatus[] = ['placed', 'accepted', 'preparing', 'ready', 'picked_up'];

/** What each view of the orders page holds. The dashboard counts the same ones. */
export function inView(view: OrderView): Prisma.OrderWhereInput {
  const now = Date.now();
  switch (view) {
    case 'all':
      return {};
    case 'active':
      return { status: { in: ACTIVE } };
    case 'late':
      return { status: { in: ACTIVE }, readyBy: { lt: new Date(now - HOUR_MS) } };
    case 'undelivered':
      // Nobody has given money to anyone for it yet.
      return {
        status: 'undelivered',
        placedAt: { gt: new Date(now - 30 * DAY_MS) },
        adjustments: { none: {} },
        payments: { none: { attempts: { some: { refunds: { some: {} } } } } },
      };
  }
}

export const summaryParts = {
  customer: { select: { name: true } },
  deliveries: { ...taken, orderBy: { offeredAt: 'desc' }, take: 1 },
  payments: { select: { provider: true, status: true } },
} satisfies Prisma.OrderInclude;
type SummaryRow = Prisma.OrderGetPayload<{ include: typeof summaryParts }>;

export const toOrderSummary = (row: SummaryRow): AdminOrderSummary => ({
  id: row.id,
  number: row.number,
  status: row.status,
  createdAt: row.createdAt.toISOString(),
  readyBy: row.readyBy?.toISOString() ?? null,
  customerName: row.contactName ?? row.customer.name,
  restaurantName: row.restaurantName,
  branchName: row.branchName,
  partnerName: row.deliveries[0]?.partner.user.name ?? null,
  provider: providerOf(row.payments),
  totalPaise: row.totalPaise,
});

const providerOf = (
  payments: { provider: PaymentProvider; status: string }[],
): PaymentProvider | null =>
  payments.find(({ status }) => status !== 'cancelled')?.provider ?? null;

export const orderParts = {
  ...lineParts,
  customer: { select: { name: true } },
  branch: { select: { restaurantId: true } },
  payments: {
    orderBy: { createdAt: 'asc' },
    include: { attempts: { include: { refunds: true } } },
  },
  deliveries: {
    orderBy: { offeredAt: 'desc' },
    include: { partner: { include: { user: true } } },
  },
  commission: { include: { item: true } },
  adjustments: { orderBy: { createdAt: 'desc' } },
  tickets: { orderBy: { createdAt: 'desc' } },
} satisfies Prisma.OrderInclude;
type OrderRow = Prisma.OrderGetPayload<{ include: typeof orderParts }>;

const TAKEN: readonly string[] = taken.where.status.in;

export function toAdminOrder(row: OrderRow): AdminOrder {
  const bill: Bill = {
    subtotalPaise: row.subtotalPaise,
    discountPaise: row.discountPaise,
    packagingFeePaise: row.packagingFeePaise,
    deliveryFeePaise: row.deliveryFeePaise,
    platformFeePaise: row.platformFeePaise,
    foodTaxPaise: row.foodTaxPaise,
    serviceTaxPaise: row.serviceTaxPaise,
    totalPaise: row.totalPaise,
  };
  return {
    ...toOrderSummary({
      ...row,
      deliveries: row.deliveries.filter(({ status }) => TAKEN.includes(status)),
    }),
    customer: {
      id: row.customerId,
      name: row.contactName ?? row.customer.name,
      phone: row.contactPhone,
    },
    restaurantId: row.branch.restaurantId,
    address: [row.unit, row.street, row.landmark, row.city, `${row.state} ${row.pincode}`]
      .filter(Boolean)
      .join(', '),
    instructions: row.instructions,
    lines: toLines(row),
    bill,
    couponCode: row.couponCode,
    timeline: toTimeline(row),
    payments: row.payments.map(({ id, provider, status, amountPaise, attempts }) => ({
      id,
      provider,
      status,
      amountPaise,
      refundedPaise: attempts
        .flatMap(({ refunds }) => refunds)
        .filter((refund) => refund.status !== 'failed')
        .reduce((sum, refund) => sum + refund.amountPaise, 0),
    })),
    deliveries: row.deliveries.map(({ partner, ...delivery }) => ({
      id: delivery.id,
      partnerId: partner.id,
      partnerName: partner.user.name,
      phone: partner.user.phone,
      vehicle: partner.vehicle,
      status: delivery.status,
      offeredAt: delivery.offeredAt.toISOString(),
      endedAt: delivery.endedAt?.toISOString() ?? null,
      earnedPaise: delivery.earnedPaise,
      collectedPaise: delivery.collectedPaise,
    })),
    commission: row.commission && {
      basisPoints: row.commission.basisPoints,
      commissionPaise: row.commission.commissionPaise,
      earningPaise: row.commission.earningPaise,
      isSettled: row.commission.item !== null,
    },
    adjustments: row.adjustments.map(toAdjustment),
    tickets: row.tickets.map(({ id, subject, status }) => ({
      id,
      subject,
      isResolved: status === 'resolved',
    })),
    canStop: canMove(row.status, 'cancelled', 'staff'),
    canRelease: row.deliveries.some(({ status }) => status === 'accepted'),
    canFinish: canMove(row.status, 'delivered', 'staff'),
  };
}

export const toAdjustment = (row: {
  id: string;
  amountPaise: number;
  note: string;
  createdAt: Date;
}) => ({
  id: row.id,
  amountPaise: row.amountPaise,
  note: row.note,
  createdAt: row.createdAt.toISOString(),
});
