import { Injectable } from '@nestjs/common';
import { isOpenAt, type LocationQuery, type RestaurantListQuery } from '@tastora/schemas';
import type {
  MenuCategory,
  Page,
  PublicRestaurant,
  PublicRestaurantSummary,
  RestaurantSort,
} from '@tastora/types';
import { PrismaService } from '../database/prisma.service';
import { Prisma } from '../generated/prisma/client';
import { notFound } from '../restaurants/restaurant-access.service';
import {
  branchParts,
  currentMenu,
  toBranchDetails,
  toCuisine,
  toMenuCategory,
} from '../restaurants/views';
import {
  discoverable,
  servingRestaurants,
  type ServingRow,
  textMatches,
  totalOf,
  WITH_TOTAL,
} from './service-area';

const summaryParts = {
  cuisines: {
    where: { cuisine: { isActive: true } },
    include: { cuisine: true },
    orderBy: { cuisine: { sortOrder: 'asc' } },
  },
} satisfies Prisma.RestaurantInclude;

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

const ORDER: Record<RestaurantSort, Prisma.Sql> = {
  nearest: Prisma.sql`"distanceMeters"`,
  rating: Prisma.sql`average DESC NULLS LAST, count DESC, "distanceMeters"`,
  price_low: Prisma.sql`"typicalPricePaise" NULLS LAST, "distanceMeters"`,
  price_high: Prisma.sql`"typicalPricePaise" DESC NULLS LAST, "distanceMeters"`,
};

@Injectable()
export class PublicRestaurantsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(query: RestaurantListQuery): Promise<Page<PublicRestaurantSummary>> {
    const exact = await this.find(query, false);
    if (exact.total > 0 || !query.search) return exact;
    return this.find(query, true);
  }

  /** Every one of `ids` that is still public, wherever it delivers, in the same order. */
  async summaries(ids: string[], location: LocationQuery): Promise<PublicRestaurantSummary[]> {
    if (ids.length === 0) return [];
    const rows = await this.prisma.$queryRaw<ServingRow[]>`
      ${servingRestaurants(location, { ids })}
      SELECT * FROM serving
      ORDER BY array_position(${ids}::uuid[], "restaurantId")`;
    return this.describe(rows);
  }

  async get(idOrSlug: string, location: LocationQuery): Promise<PublicRestaurant> {
    const row = await this.prisma.restaurant.findFirst({
      where: { ...discoverable, ...identify(idOrSlug) },
      select: {
        id: true,
        fssaiNumber: true,
        branches: {
          where: { deletedAt: null },
          include: branchParts,
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        },
      },
    });
    const [summary] = row ? await this.summaries([row.id], location) : [];
    if (!row || !summary) throw notFound('Restaurant');
    const now = new Date();
    return {
      ...summary,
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

  private async find(
    query: RestaurantListQuery,
    lenient: boolean,
  ): Promise<Page<PublicRestaurantSummary>> {
    const { search, cuisine, openNow, pureVeg, minRating, sort, page, pageSize } = query;
    const conditions = [Prisma.sql`TRUE`];
    if (openNow) conditions.push(Prisma.sql`"isOpen"`);
    if (pureVeg) conditions.push(Prisma.sql`"isPureVeg"`);
    if (minRating) conditions.push(Prisma.sql`average >= ${minRating}::float8`);
    if (cuisine) conditions.push(hasCuisine(Prisma.sql`c.slug = ${cuisine}`));
    if (search) {
      const byName = textMatches(Prisma.sql`r.name`, search, lenient);
      const byCuisine = hasCuisine(textMatches(Prisma.sql`c.name`, search, lenient));
      conditions.push(Prisma.sql`(${byName} OR ${byCuisine})`);
    }
    const matching = Prisma.sql`
      FROM serving JOIN restaurants r ON r.id = "restaurantId"
      WHERE ${Prisma.join(conditions, ' AND ')}`;
    const serving = servingRestaurants(query, { delivered: true });

    const rows = await this.prisma.$queryRaw<(ServingRow & { total: number })[]>`
        ${serving} SELECT serving.*, ${WITH_TOTAL} ${matching}
        ORDER BY "isOpen" DESC, ${ORDER[sort]}, r.name, r.id
        LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`;
    const total = await totalOf(
      rows,
      page,
      () => this.prisma.$queryRaw<{ total: number }[]>`
        ${serving} SELECT count(*)::int AS total ${matching}`,
    );
    return { items: await this.describe(rows), page, pageSize, total };
  }

  private async describe(rows: ServingRow[]): Promise<PublicRestaurantSummary[]> {
    const details = await this.prisma.restaurant.findMany({
      where: { id: { in: rows.map((row) => row.restaurantId) } },
      include: summaryParts,
    });
    const byId = new Map(details.map((detail) => [detail.id, detail]));
    return rows.flatMap((row) => {
      const detail = byId.get(row.restaurantId);
      if (!detail) return [];
      return {
        id: detail.id,
        name: detail.name,
        slug: detail.slug,
        description: detail.description,
        coverImageId: detail.coverImageId,
        cuisines: detail.cuisines.map(({ cuisine }) => toCuisine(cuisine)),
        rating: { average: row.average, count: row.count },
        typicalPricePaise: row.typicalPricePaise,
        isPureVeg: row.isPureVeg,
        branchId: row.branchId,
        isOpen: row.isOpen,
        delivers: row.delivers,
        distanceMeters: row.distanceMeters,
      };
    });
  }
}

export const identify = (value: string): Prisma.RestaurantWhereInput =>
  UUID.test(value) ? { id: value } : { slug: value };

const hasCuisine = (condition: Prisma.Sql): Prisma.Sql => Prisma.sql`EXISTS (
  SELECT 1 FROM restaurant_cuisines rc JOIN cuisines c ON c.id = rc.cuisine_id
  WHERE rc.restaurant_id = "restaurantId" AND c.is_active AND ${condition})`;
