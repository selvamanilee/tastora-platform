import { HttpStatus, Injectable } from '@nestjs/common';
import { formatOrderNumber } from '@tastora/schemas';
import type { DayRange, ExportName } from '@tastora/types';
import { ApiException } from '../common/api-exception';
import { recordAudit, SETTINGS_ID } from '../common/audit';
import { inDays } from '../common/india';
import { PrismaService } from '../database/prisma.service';
import { type ClosedOrder, closedOrders } from './closed-orders';
import { type Column, toCsv } from './csv';

/** Built in memory, so there is an end to it. */
const MAX_ROWS = 50_000;
const take = MAX_ROWS + 1;

const rupees = (paise: number) => paise / 100;
const money = <T>(heading: string, value: (row: T) => number): Column<T> => [
  `${heading} (INR)`,
  (row) => rupees(value(row)),
];

const ORDER_COLUMNS: Column<ClosedOrder>[] = [
  ['Order', (row) => formatOrderNumber(row.number)],
  ['Ended', (row) => row.closedAt],
  ['Status', (row) => row.status],
  ['Restaurant', (row) => row.restaurantName],
  ['Branch', (row) => row.branchName],
  money('Food', (row) => row.foodPaise),
  money('Discount', (row) => row.discountPaise),
  money('Packaging', (row) => row.packagingFeePaise),
  money('Delivery fee', (row) => row.deliveryFeePaise),
  money('Platform fee', (row) => row.platformFeePaise),
  money('Tax on food', (row) => row.foodTaxPaise),
  money('Tax on fees', (row) => row.serviceTaxPaise),
  money('Bill', (row) => row.totalPaise),
  money('Paid online', (row) => row.onlinePaise),
  money('Paid in cash', (row) => row.cashPaise),
  money('Refunded', (row) => row.refundedPaise),
  money('Commission', (row) => row.commissionPaise),
  money('Restaurant earned', (row) => row.earningPaise),
  money('Delivery partner earned', (row) => row.partnerPayPaise),
  money('Razorpay fee', (row) => row.gatewayFeePaise),
];

/** Downloads for accountants. No phone numbers or addresses leave with them. */
@Injectable()
export class ExportsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(actorId: string, name: ExportName, range: DayRange): Promise<string> {
    const csv = await this.write(name, range);
    await recordAudit(this.prisma, {
      actorId,
      action: 'report.downloaded',
      entityType: 'report',
      entityId: SETTINGS_ID,
      details: { report: name, ...range },
    });
    return csv;
  }

  private write(name: ExportName, range: DayRange): Promise<string> {
    switch (name) {
      case 'orders':
        return this.orders(range);
      case 'payments':
        return this.payments(range);
      case 'refunds':
        return this.refunds(range);
      case 'settlements':
        return this.settlements(range);
      case 'transfers':
        return this.transfers(range);
    }
  }

  private async orders(range: DayRange): Promise<string> {
    const rows = await this.prisma.$queryRaw<ClosedOrder[]>`
      ${closedOrders(range)} ORDER BY h.at, o.id LIMIT ${take}`;
    return finish(rows, ORDER_COLUMNS);
  }

  private async payments(range: DayRange): Promise<string> {
    const rows = await this.prisma.payment.findMany({
      where: { status: 'paid', paidAt: inDays(range) },
      include: {
        order: { select: { number: true, restaurantName: true } },
        attempts: { where: { status: 'captured' }, orderBy: { startedAt: 'asc' } },
      },
      orderBy: [{ paidAt: 'asc' }, { id: 'asc' }],
      take,
    });
    return finish(rows, [
      ['Paid', (row) => row.paidAt],
      ['Order', (row) => formatOrderNumber(row.order.number)],
      ['Restaurant', (row) => row.order.restaurantName],
      ['Paid by', (row) => row.provider],
      ['Razorpay payment', (row) => row.attempts.map((a) => a.providerPaymentId).join(' ')],
      ['Method', (row) => row.attempts.map((a) => a.method ?? '').join(' ')],
      money('Amount', (row) => row.amountPaise),
      money('Razorpay fee', (row) => row.attempts.reduce((sum, a) => sum + (a.feePaise ?? 0), 0)),
    ]);
  }

  private async refunds(range: DayRange): Promise<string> {
    const rows = await this.prisma.refund.findMany({
      where: { createdAt: inDays(range) },
      include: {
        requestedBy: { select: { name: true } },
        attempt: {
          include: {
            payment: { include: { order: { select: { number: true, restaurantName: true } } } },
          },
        },
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take,
    });
    return finish(rows, [
      ['Asked for', (row) => row.createdAt],
      ['Order', (row) => formatOrderNumber(row.attempt.payment.order.number)],
      ['Restaurant', (row) => row.attempt.payment.order.restaurantName],
      ['Status', (row) => row.status],
      ['Reason', (row) => row.reason],
      ['Note', (row) => row.note],
      ['By', (row) => row.requestedBy?.name ?? null],
      ['Razorpay refund', (row) => row.providerRefundId],
      money('Amount', (row) => row.amountPaise),
    ]);
  }

  private async settlements(range: DayRange): Promise<string> {
    const rows = await this.prisma.settlement.findMany({
      where: { createdAt: inDays(range) },
      include: { restaurant: { select: { name: true } } },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take,
    });
    return finish(rows, [
      ['Prepared', (row) => row.createdAt],
      ['Restaurant', (row) => row.restaurant.name],
      ['Orders up to', (row) => row.until.toISOString().slice(0, 10)],
      ['Orders', (row) => row.orderCount],
      ['Status', (row) => row.status],
      ['Paid or cancelled', (row) => row.closedAt],
      ['Bank reference', (row) => row.reference],
      money('Amount', (row) => row.amountPaise),
    ]);
  }

  private async transfers(range: DayRange): Promise<string> {
    const rows = await this.prisma.partnerTransfer.findMany({
      where: { createdAt: inDays(range) },
      include: {
        partner: { include: { user: { select: { name: true } } } },
        createdBy: { select: { name: true } },
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take,
    });
    return finish(rows, [
      ['Recorded', (row) => row.createdAt],
      ['Delivery partner', (row) => row.partner.user.name],
      ['What', (row) => (row.kind === 'paid_out' ? 'Paid to partner' : 'Cash from partner')],
      ['Reference', (row) => row.reference],
      ['By', (row) => row.createdBy?.name ?? null],
      money('Amount', (row) => row.amountPaise),
    ]);
  }
}

/** The rows come first, so that their type is known when the columns are read. */
function finish<T>(rows: T[], columns: Column<NoInfer<T>>[]): string {
  if (rows.length > MAX_ROWS) {
    throw new ApiException(
      HttpStatus.BAD_REQUEST,
      'TOO_MANY_ROWS',
      'That is too much for one file. Choose fewer days.',
    );
  }
  return toCsv(columns, rows);
}
