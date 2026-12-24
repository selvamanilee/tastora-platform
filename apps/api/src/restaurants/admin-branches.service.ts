import { Injectable } from '@nestjs/common';
import { type AdminBranchListQuery, type BranchAcceptingInput, isOpenAt } from '@tastora/schemas';
import type { AdminBranch, Page } from '@tastora/types';
import { recordAudit } from '../common/audit';
import { containing } from '../common/search';
import { PrismaService } from '../database/prisma.service';
import type { Prisma } from '../generated/prisma/client';
import { inView } from '../orders/admin-order-views';
import { notFound } from './restaurant-access.service';
import { branchParts, toBranch } from './views';

const parts = () =>
  ({
    ...branchParts,
    restaurant: { select: { name: true, status: true } },
    _count: { select: { orders: { where: inView('active') } } },
  }) satisfies Prisma.RestaurantBranchInclude;
type Row = Prisma.RestaurantBranchGetPayload<{ include: ReturnType<typeof parts> }>;

@Injectable()
export class AdminBranchesService {
  constructor(private readonly prisma: PrismaService) {}

  async list({ search, page, pageSize }: AdminBranchListQuery): Promise<Page<AdminBranch>> {
    const text = containing(search);
    const where: Prisma.RestaurantBranchWhereInput = {
      deletedAt: null,
      ...(search && {
        OR: [
          { name: text },
          { city: text },
          { pincode: search },
          { phone: text },
          { restaurant: { name: text } },
        ],
      }),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.restaurantBranch.findMany({
        where,
        include: parts(),
        orderBy: [{ restaurant: { name: 'asc' } }, { name: 'asc' }, { id: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.restaurantBranch.count({ where }),
    ]);
    return { items: rows.map(toAdminBranch), page, pageSize, total };
  }

  /** The owner has the same switch, and can change it back. */
  async setAccepting(
    actorId: string,
    id: string,
    input: BranchAcceptingInput,
  ): Promise<AdminBranch> {
    const { isAcceptingOrders } = input;
    return this.prisma.$transaction(async (tx) => {
      const { count } = await tx.restaurantBranch.updateMany({
        where: { id, deletedAt: null },
        data: { isAcceptingOrders },
      });
      if (!count) throw notFound('Branch');
      await recordAudit(tx, {
        actorId,
        action: isAcceptingOrders ? 'branch.resumed' : 'branch.paused',
        entityType: 'branch',
        entityId: id,
        details: input.isAcceptingOrders ? {} : { reason: input.reason },
      });
      return toAdminBranch(
        await tx.restaurantBranch.findUniqueOrThrow({ where: { id }, include: parts() }),
      );
    });
  }
}

function toAdminBranch(row: Row): AdminBranch {
  const { hours, holidays } = toBranch(row);
  return {
    id: row.id,
    name: row.name,
    restaurantId: row.restaurantId,
    restaurantName: row.restaurant.name,
    restaurantStatus: row.restaurant.status,
    address: `${row.addressLine}, ${row.city} ${row.pincode}`,
    city: row.city,
    phone: row.phone,
    isAcceptingOrders: row.isAcceptingOrders,
    isOpen: row.isAcceptingOrders && isOpenAt(hours, holidays, new Date()),
    activeOrders: row._count.orders,
  };
}
