import { Injectable } from '@nestjs/common';
import type { OrderListQuery } from '@tastora/schemas';
import type {
  Order,
  OrderEvent,
  OrderLine,
  OrderPayment,
  OrderSummary,
  Page,
  PaymentAttempt,
} from '@tastora/types';
import { PrismaService } from '../database/prisma.service';
import type { Prisma } from '../generated/prisma/client';
import { notFound } from '../restaurants/restaurant-access.service';
import { answerBy, canMove, isStopped } from './order-moves';
import { PaymentMethodsService } from './payment-methods.service';
import { payBy } from './payment-window';

type Tx = Prisma.TransactionClient;

export const attemptParts = {
  attempts: {
    orderBy: { startedAt: 'desc' },
    include: { refunds: { orderBy: { createdAt: 'desc' } } },
  },
} satisfies Prisma.PaymentInclude;

export const lineParts = {
  items: {
    orderBy: { position: 'asc' },
    include: { addons: { orderBy: { position: 'asc' } } },
  },
  history: { orderBy: { id: 'asc' } },
} satisfies Prisma.OrderInclude;
const orderParts = {
  ...lineParts,
  payments: { include: attemptParts },
} satisfies Prisma.OrderInclude;
type OrderRow = Prisma.OrderGetPayload<{ include: typeof orderParts }>;
type AttemptRow = OrderRow['payments'][number]['attempts'][number];

/** An order as its customer sees it. */
@Injectable()
export class OrderViewsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly methods: PaymentMethodsService,
  ) {}

  async get(customerId: string, id: string, tx: Tx = this.prisma): Promise<Order> {
    const row = await tx.order.findFirst({ where: { id, customerId }, include: orderParts });
    if (!row) throw notFound('Order');
    return { ...toOrder(row), payment: await this.payment(tx, row) };
  }

  /** The latest first, including those that were never paid. */
  async list(customerId: string, { page, pageSize }: OrderListQuery): Promise<Page<OrderSummary>> {
    const where = { customerId };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.order.findMany({
        where,
        include: {
          items: { orderBy: { position: 'asc' }, select: { name: true, quantity: true } },
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.order.count({ where }),
    ]);
    return {
      items: rows.map((row) => ({
        id: row.id,
        number: row.number,
        status: row.status,
        createdAt: row.createdAt.toISOString(),
        restaurantName: row.restaurantName,
        branchName: row.branchName,
        dishes: row.items,
        totalPaise: row.totalPaise,
      })),
      page,
      pageSize,
      total,
    };
  }

  private async payment(tx: Tx, row: OrderRow): Promise<OrderPayment> {
    const until = payBy(row.createdAt);
    const isPlaced = row.status !== 'awaiting_payment';
    const used = isPlaced && row.payments.find((p) => p.status !== 'cancelled');
    return {
      due:
        row.status === 'awaiting_payment' && until > new Date()
          ? {
              payBy: until.toISOString(),
              canPayOnline: this.methods.canPayOnline(row.totalPaise),
              cashProblem: await this.methods.cashProblem(tx, row),
            }
          : null,
      provider: used ? used.provider : null,
      paidAt: (used && used.paidAt?.toISOString()) || null,
      attempts: row.payments.flatMap(({ attempts }) => attempts.map(toAttempt)),
    };
  }
}

/** Leaves out staff's notes, and why a refund got stuck. */
export const toAttempt = (row: AttemptRow): PaymentAttempt => ({
  id: row.id,
  reference: row.providerPaymentId,
  status: row.status,
  amountPaise: row.amountPaise,
  method: row.method,
  failureReason: row.failureReason,
  startedAt: row.startedAt.toISOString(),
  refunds: row.refunds.map(({ id, amountPaise, status, createdAt }) => ({
    id,
    amountPaise,
    status,
    createdAt: createdAt.toISOString(),
  })),
});

type LinesRow = Prisma.OrderGetPayload<{ include: typeof lineParts }>;

export const toLines = ({ items }: LinesRow): OrderLine[] =>
  items.map((item) => ({
    name: item.name,
    foodType: item.foodType,
    variantName: item.variantName,
    addonNames: item.addons.map(({ name }) => name),
    quantity: item.quantity,
    totalPaise: item.totalPaise,
  }));

export const toTimeline = ({ history }: LinesRow): OrderEvent[] =>
  history.map(({ status, actor, reason, at }) => ({ status, actor, reason, at: at.toISOString() }));

const toOrder = (row: OrderRow): Omit<Order, 'payment'> => ({
  id: row.id,
  number: row.number,
  status: row.status,
  createdAt: row.createdAt.toISOString(),
  restaurantName: row.restaurantName,
  branchName: row.branchName,
  contactName: row.contactName,
  contactPhone: row.contactPhone,
  address: {
    unit: row.unit,
    street: row.street,
    landmark: row.landmark,
    city: row.city,
    state: row.state,
    pincode: row.pincode,
  },
  instructions: row.instructions,
  lines: toLines(row),
  couponCode: row.couponCode,
  bill: {
    subtotalPaise: row.subtotalPaise,
    discountPaise: row.discountPaise,
    packagingFeePaise: row.packagingFeePaise,
    deliveryFeePaise: row.deliveryFeePaise,
    platformFeePaise: row.platformFeePaise,
    foodTaxPaise: row.foodTaxPaise,
    serviceTaxPaise: row.serviceTaxPaise,
    totalPaise: row.totalPaise,
  },
  timeline: toTimeline(row),
  answerBy: answerBy(row)?.toISOString() ?? null,
  readyBy: isStopped(row.status) ? null : (row.readyBy?.toISOString() ?? null),
  canCancel: canMove(row.status, 'cancelled', 'customer'),
});
