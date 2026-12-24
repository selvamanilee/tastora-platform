import { Injectable } from '@nestjs/common';
import type { AdminPaymentListQuery, AdminRefundListQuery } from '@tastora/schemas';
import type { AdminPayment, AdminPaymentSummary, AdminRefund, Page } from '@tastora/types';
import { PrismaService } from '../database/prisma.service';
import type { Prisma } from '../generated/prisma/client';
import { refundable } from '../ordering/refundable';
import { attemptParts, toAttempt } from '../ordering/order-views.service';
import { notFound } from '../restaurants/restaurant-access.service';

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** An order number, however it was copied. */
const NUMBER = /^\d{4} ?\d{4}$/;

const refundParts = {
  requestedBy: { select: { name: true } },
  attempt: {
    select: {
      paymentId: true,
      payment: { select: { order: { select: { restaurantName: true } } } },
    },
  },
} satisfies Prisma.RefundInclude;
type RefundRow = Prisma.RefundGetPayload<{ include: typeof refundParts }>;

@Injectable()
export class AdminPaymentsService {
  constructor(private readonly prisma: PrismaService) {}

  /** The latest first. */
  async list(query: AdminPaymentListQuery): Promise<Page<AdminPaymentSummary>> {
    const { provider, status, search, page, pageSize } = query;
    const contains = { contains: search, mode: 'insensitive' as const };
    const where: Prisma.PaymentWhereInput = {
      provider,
      status,
      ...(search && {
        OR: [
          ...(UUID.test(search) ? [{ orderId: search }, { id: search }] : []),
          ...(NUMBER.test(search) ? [{ order: { number: Number(search.replace(' ', '')) } }] : []),
          { providerOrderId: search },
          { attempts: { some: { providerPaymentId: search } } },
          { order: { restaurantName: contains } },
          {
            order: {
              customer: { OR: [{ name: contains }, { email: contains }, { phone: contains }] },
            },
          },
        ],
      }),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.payment.findMany({
        where,
        include: { ...attemptParts, order: { include: { customer: true } } },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.payment.count({ where }),
    ]);
    return {
      items: rows.map(({ order, attempts, ...row }) => ({
        id: row.id,
        orderId: row.orderId,
        orderNumber: order.number,
        restaurantName: order.restaurantName,
        customerName: order.customer.name,
        provider: row.provider,
        status: row.status,
        amountPaise: row.amountPaise,
        refundedPaise: attempts
          .flatMap(({ refunds }) => refunds)
          .filter((refund) => refund.status !== 'failed')
          .reduce((sum, refund) => sum + refund.amountPaise, 0),
        failureReason: attempts[0]?.status === 'failed' ? attempts[0].failureReason : null,
        createdAt: row.createdAt.toISOString(),
      })),
      page,
      pageSize,
      total,
    };
  }

  async get(id: string): Promise<AdminPayment> {
    const row = await this.prisma.payment.findUnique({
      where: { id },
      include: {
        order: { include: { customer: true } },
        attempts: {
          orderBy: { startedAt: 'desc' },
          include: { refunds: { orderBy: { createdAt: 'desc' }, include: refundParts } },
        },
      },
    });
    if (!row) throw notFound('Payment');
    const { order } = row;
    return {
      id: row.id,
      orderId: row.orderId,
      orderNumber: order.number,
      restaurantName: order.restaurantName,
      customerName: order.customer.name,
      customerContact: order.customer.email ?? order.contactPhone,
      provider: row.provider,
      status: row.status,
      amountPaise: row.amountPaise,
      createdAt: row.createdAt.toISOString(),
      paidAt: row.paidAt?.toISOString() ?? null,
      attempts: row.attempts.map((attempt) => ({
        ...toAttempt(attempt),
        feePaise: attempt.feePaise,
        refundablePaise: refundable(attempt),
        refunds: attempt.refunds.map(toRefund),
      })),
    };
  }

  /** The latest first. */
  async listRefunds(query: AdminRefundListQuery): Promise<Page<AdminRefund>> {
    const { status, page, pageSize } = query;
    const where = { status };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.refund.findMany({
        where,
        include: refundParts,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.refund.count({ where }),
    ]);
    return { items: rows.map(toRefund), page, pageSize, total };
  }
}

const toRefund = (row: RefundRow): AdminRefund => ({
  id: row.id,
  paymentId: row.attempt.paymentId,
  restaurantName: row.attempt.payment.order.restaurantName,
  reference: row.providerRefundId,
  amountPaise: row.amountPaise,
  reason: row.reason,
  note: row.note,
  status: row.status,
  failureReason: row.failureReason,
  requestedBy: row.requestedBy?.name ?? null,
  createdAt: row.createdAt.toISOString(),
});
