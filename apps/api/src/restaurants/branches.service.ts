import { Injectable } from '@nestjs/common';
import type {
  BranchInput,
  SetHolidaysInput,
  SetHoursInput,
  UpdateBranchInput,
} from '@tastora/schemas';
import type { Branch } from '@tastora/types';
import { PrismaService } from '../database/prisma.service';
import { notFound, RestaurantAccessService } from './restaurant-access.service';
import { branchParts, toBranch } from './views';

@Injectable()
export class BranchesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: RestaurantAccessService,
  ) {}

  async list(ownerId: string): Promise<Branch[]> {
    const restaurantId = await this.access.idFor(ownerId);
    const rows = await this.prisma.restaurantBranch.findMany({
      where: { restaurantId, deletedAt: null },
      include: branchParts,
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    return rows.map(toBranch);
  }

  async create(ownerId: string, input: BranchInput): Promise<Branch> {
    const restaurantId = await this.access.idFor(ownerId);
    return toBranch(
      await this.prisma.restaurantBranch.create({
        data: { ...input, restaurantId },
        include: branchParts,
      }),
    );
  }

  async update(ownerId: string, id: string, input: UpdateBranchInput): Promise<Branch> {
    await this.check(ownerId, id);
    return toBranch(
      await this.prisma.restaurantBranch.update({
        where: { id },
        data: input,
        include: branchParts,
      }),
    );
  }

  /** Kept in the database, because past orders will refer to it. */
  async remove(ownerId: string, id: string): Promise<void> {
    await this.check(ownerId, id);
    await this.prisma.restaurantBranch.update({ where: { id }, data: { deletedAt: new Date() } });
  }

  async setHours(ownerId: string, id: string, { hours }: SetHoursInput): Promise<Branch> {
    await this.check(ownerId, id);
    await this.prisma.$transaction([
      this.prisma.operatingHours.deleteMany({ where: { branchId: id } }),
      this.prisma.operatingHours.createMany({ data: hours.map((h) => ({ ...h, branchId: id })) }),
    ]);
    return this.get(id);
  }

  async setHolidays(ownerId: string, id: string, { holidays }: SetHolidaysInput): Promise<Branch> {
    await this.check(ownerId, id);
    await this.prisma.$transaction([
      this.prisma.branchHoliday.deleteMany({ where: { branchId: id } }),
      this.prisma.branchHoliday.createMany({
        data: holidays.map((date) => ({ branchId: id, date: new Date(date) })),
      }),
    ]);
    return this.get(id);
  }

  /** Marks one item as available or sold out at this branch only. */
  async setItemAvailability(
    ownerId: string,
    branchId: string,
    foodItemId: string,
    isAvailable: boolean,
  ): Promise<Branch> {
    const restaurantId = await this.check(ownerId, branchId);
    const item = await this.prisma.foodItem.count({
      where: { id: foodItemId, restaurantId, deletedAt: null },
    });
    if (!item) throw notFound('Menu item');

    const key = { branchId, foodItemId };
    if (isAvailable) {
      await this.prisma.branchUnavailableItem.deleteMany({ where: key });
    } else {
      await this.prisma.branchUnavailableItem.createMany({ data: key, skipDuplicates: true });
    }
    return this.get(branchId);
  }

  private async get(id: string): Promise<Branch> {
    return toBranch(
      await this.prisma.restaurantBranch.findUniqueOrThrow({ where: { id }, include: branchParts }),
    );
  }

  /** Confirms the branch belongs to this owner, and returns the restaurant's id. */
  private async check(ownerId: string, id: string): Promise<string> {
    const restaurantId = await this.access.idFor(ownerId);
    const found = await this.prisma.restaurantBranch.count({
      where: { id, restaurantId, deletedAt: null },
    });
    if (!found) throw notFound('Branch');
    return restaurantId;
  }
}
