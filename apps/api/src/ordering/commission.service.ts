import { Injectable } from '@nestjs/common';
import type { RestaurantRateListQuery } from '@tastora/schemas';
import type { CommissionSettings, Page, RestaurantRate } from '@tastora/types';
import { recordAudit, SETTINGS_ID } from '../common/audit';
import { containing } from '../common/search';
import { PrismaService } from '../database/prisma.service';
import type { Prisma } from '../generated/prisma/client';
import { lockStatus } from '../restaurants/restaurant-access.service';

type Tx = Prisma.TransactionClient;
const ONLY_ROW = { id: 1 };

/** What part of its sales a restaurant pays to Tastora. Orders keep the rate they were made with. */
@Injectable()
export class CommissionService {
  constructor(private readonly prisma: PrismaService) {}

  async getSettings(tx: Tx = this.prisma): Promise<CommissionSettings> {
    const { basisPoints } = await tx.commissionSettings.findUniqueOrThrow({ where: ONLY_ROW });
    return { basisPoints };
  }

  async rateFor(tx: Tx, restaurantId: string): Promise<number> {
    const { commissionBasisPoints } = await tx.restaurant.findUniqueOrThrow({
      where: { id: restaurantId },
      select: { commissionBasisPoints: true },
    });
    return commissionBasisPoints ?? (await this.getSettings(tx)).basisPoints;
  }

  async updateSettings(actorId: string, input: CommissionSettings): Promise<CommissionSettings> {
    return this.prisma.$transaction(async (tx) => {
      const before = await this.getSettings(tx);
      await tx.commissionSettings.update({ where: ONLY_ROW, data: input });
      await recordAudit(tx, {
        actorId,
        action: 'commission.updated',
        entityType: 'commission_settings',
        entityId: SETTINGS_ID,
        details: { before: { ...before }, after: { ...input } },
      });
      return input;
    });
  }

  /** Restaurants that sell or have sold, by name. */
  async listRates(query: RestaurantRateListQuery): Promise<Page<RestaurantRate>> {
    const { search, page, pageSize } = query;
    const where: Prisma.RestaurantWhereInput = {
      status: { in: ['approved', 'suspended'] },
      ...(search && { name: containing(search) }),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.restaurant.findMany({
        where,
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.restaurant.count({ where }),
    ]);
    const items = rows.map(({ id, name, commissionBasisPoints }) => ({
      id,
      name,
      basisPoints: commissionBasisPoints,
    }));
    return { items, page, pageSize, total };
  }

  async setRate(
    actorId: string,
    restaurantId: string,
    basisPoints: number | null,
  ): Promise<RestaurantRate> {
    return this.prisma.$transaction(async (tx) => {
      await lockStatus(tx, restaurantId);
      const before = await tx.restaurant.findUniqueOrThrow({ where: { id: restaurantId } });
      await tx.restaurant.update({
        where: { id: restaurantId },
        data: { commissionBasisPoints: basisPoints },
      });
      await recordAudit(tx, {
        actorId,
        action: 'restaurant.commission_changed',
        entityType: 'restaurant',
        entityId: restaurantId,
        details: { before: before.commissionBasisPoints, after: basisPoints },
      });
      return { id: restaurantId, name: before.name, basisPoints };
    });
  }
}
