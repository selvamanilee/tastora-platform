import { Injectable } from '@nestjs/common';
import { isOpenAt, type PublicRestaurantListQuery } from '@tastora/schemas';
import type { MenuCategory, Page, PublicRestaurant, PublicRestaurantSummary } from '@tastora/types';
import { PrismaService } from '../database/prisma.service';
import type { Prisma } from '../generated/prisma/client';
import { notFound } from './restaurant-access.service';
import { branchParts, currentMenu, toBranchDetails, toCuisine, toMenuCategory } from './views';

/** The one rule for what the public can see. Every public query must include it. */
const discoverable = {
  status: 'approved',
  branches: { some: { deletedAt: null } },
} satisfies Prisma.RestaurantWhereInput;

const summaryParts = {
  cuisines: {
    where: { cuisine: { isActive: true } },
    include: { cuisine: true },
    orderBy: { cuisine: { sortOrder: 'asc' } },
  },
} satisfies Prisma.RestaurantInclude;

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

@Injectable()
export class PublicRestaurantsService {
  constructor(private readonly prisma: PrismaService) {}

  async list({
    page,
    pageSize,
  }: PublicRestaurantListQuery): Promise<Page<PublicRestaurantSummary>> {
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.restaurant.findMany({
        where: discoverable,
        include: summaryParts,
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.restaurant.count({ where: discoverable }),
    ]);
    return { items: rows.map(toSummary), page, pageSize, total };
  }

  async get(idOrSlug: string): Promise<PublicRestaurant> {
    const row = await this.prisma.restaurant.findFirst({
      where: { ...discoverable, ...identify(idOrSlug) },
      include: {
        ...summaryParts,
        branches: {
          where: { deletedAt: null },
          include: branchParts,
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        },
      },
    });
    if (!row) throw notFound('Restaurant');
    const now = new Date();
    return {
      ...toSummary(row),
      fssaiNumber: row.fssaiNumber,
      branches: row.branches.map((branch) => {
        const details = toBranchDetails(branch);
        const isOpen = branch.isAcceptingOrders && isOpenAt(details.hours, details.holidays, now);
        return { ...details, isOpen };
      }),
    };
  }

  /** Sold-out items stay visible, marked as unavailable. With a branch, its own stock counts too. */
  async menu(idOrSlug: string, branchId?: string): Promise<MenuCategory[]> {
    const restaurant = await this.prisma.restaurant.findFirst({
      where: { ...discoverable, ...identify(idOrSlug) },
      include: {
        categories: currentMenu,
        branches: {
          where: { deletedAt: null, id: branchId },
          include: { unavailableItems: true },
        },
      },
    });
    if (!restaurant) throw notFound('Restaurant');
    if (branchId && restaurant.branches.length === 0) throw notFound('Branch');

    const soldOut = new Set(
      branchId ? restaurant.branches[0]?.unavailableItems.map((i) => i.foodItemId) : [],
    );
    return restaurant.categories
      .filter((category) => category.items.length > 0)
      .map(toMenuCategory)
      .map((category) => ({
        ...category,
        items: category.items.map((item) => ({
          ...item,
          isAvailable: item.isAvailable && !soldOut.has(item.id),
          addons: item.addons.filter((addon) => addon.isAvailable),
        })),
      }));
  }
}

const identify = (value: string): Prisma.RestaurantWhereInput =>
  UUID.test(value) ? { id: value } : { slug: value };

const toSummary = (
  row: Prisma.RestaurantGetPayload<{ include: typeof summaryParts }>,
): PublicRestaurantSummary => ({
  id: row.id,
  name: row.name,
  slug: row.slug,
  description: row.description,
  coverImageId: row.coverImageId,
  cuisines: row.cuisines.map(({ cuisine }) => toCuisine(cuisine)),
});
