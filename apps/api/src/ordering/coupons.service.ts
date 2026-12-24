import { HttpStatus, Injectable } from '@nestjs/common';
import type { CreateCouponInput } from '@tastora/schemas';
import type { Coupon } from '@tastora/types';
import { ApiException } from '../common/api-exception';
import { recordAudit } from '../common/audit';
import { isUniqueViolation } from '../database/errors';
import { PrismaService } from '../database/prisma.service';
import type { Coupon as CouponRow, Prisma } from '../generated/prisma/client';
import { notFound } from '../restaurants/restaurant-access.service';
import type { CouponUse } from './coupon-rules';

/** An unpaid order keeps its coupon for this long. After that, the coupon can be used again. */
const UNPAID_HOLD_MS = 30 * 60_000;

type Tx = Prisma.TransactionClient;

/** Orders that count towards a coupon's limits. */
const counted = (now = new Date()): Prisma.OrderWhereInput => ({
  OR: [
    { status: { not: 'awaiting_payment' } },
    { createdAt: { gt: new Date(now.getTime() - UNPAID_HOLD_MS) } },
  ],
});

@Injectable()
export class CouponsService {
  constructor(private readonly prisma: PrismaService) {}

  async use(tx: Tx, couponId: string, customerId: string): Promise<CouponUse> {
    const [total, byCustomer] = [
      await tx.couponRedemption.count({ where: { couponId, order: counted() } }),
      await tx.couponRedemption.count({ where: { couponId, order: { ...counted(), customerId } } }),
    ];
    return { total, byCustomer };
  }

  /** The latest first. */
  async list(): Promise<Coupon[]> {
    const rows = await this.prisma.coupon.findMany({
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      include: { _count: { select: { redemptions: { where: { order: counted() } } } } },
    });
    return rows.map((row) => toCoupon(row, row._count.redemptions));
  }

  async create(actorId: string, input: CreateCouponInput): Promise<Coupon> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const row = await tx.coupon.create({ data: input });
        await recordAudit(tx, {
          actorId,
          action: 'coupon.created',
          entityType: 'coupon',
          entityId: row.id,
          details: { ...input },
        });
        return toCoupon(row, 0);
      });
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      throw new ApiException(
        HttpStatus.CONFLICT,
        'COUPON_EXISTS',
        'There is already a coupon with this code.',
      );
    }
  }

  async setActive(actorId: string, id: string, isActive: boolean): Promise<Coupon> {
    return this.prisma.$transaction(async (tx) => {
      const { count } = await tx.coupon.updateMany({ where: { id }, data: { isActive } });
      if (!count) throw notFound('Coupon');
      await recordAudit(tx, {
        actorId,
        action: isActive ? 'coupon.switched_on' : 'coupon.switched_off',
        entityType: 'coupon',
        entityId: id,
      });
      return toCoupon(
        await tx.coupon.findUniqueOrThrow({ where: { id } }),
        await tx.couponRedemption.count({ where: { couponId: id, order: counted() } }),
      );
    });
  }
}

const toCoupon = (row: CouponRow, usedCount: number): Coupon => ({
  id: row.id,
  code: row.code,
  kind: row.kind,
  value: row.value,
  maxDiscountPaise: row.maxDiscountPaise,
  minSubtotalPaise: row.minSubtotalPaise,
  startsAt: row.startsAt.toISOString(),
  endsAt: row.endsAt?.toISOString() ?? null,
  totalLimit: row.totalLimit,
  perCustomerLimit: row.perCustomerLimit,
  isActive: row.isActive,
  usedCount,
});
