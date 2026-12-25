import { Injectable } from '@nestjs/common';
import type { DishSearchQuery, SuggestionsQuery } from '@tastora/schemas';
import type { DishResult, DishSort, FoodType, Page, SearchSuggestions } from '@tastora/types';
import { PrismaService } from '../database/prisma.service';
import { Prisma } from '../generated/prisma/client';
import { itemParts, toMenuItem } from '../restaurants/views';
import {
  servingRestaurants,
  type ServingRow,
  textMatches,
  totalOf,
  WITH_TOTAL,
} from './service-area';

const SUGGESTED_RESTAURANTS = 4;
const SUGGESTED_DISHES = 6;
const SUGGESTED_CUISINES = 3;

/** Dishes that the branch serving this location can make now. */
const AVAILABLE_DISHES = Prisma.sql`
  FROM serving
  JOIN restaurants r ON r.id = "restaurantId"
  JOIN food_items i ON i.restaurant_id = r.id AND i.deleted_at IS NULL AND i.is_available
  JOIN menu_categories m ON m.id = i.category_id
  WHERE NOT EXISTS (SELECT 1 FROM branch_unavailable_items u
                    WHERE u.branch_id = "branchId" AND u.food_item_id = i.id)`;

@Injectable()
export class SearchService {
  constructor(private readonly prisma: PrismaService) {}

  async dishes(query: DishSearchQuery): Promise<Page<DishResult>> {
    const exact = await this.findDishes(query, false);
    return exact.total > 0 ? exact : this.findDishes(query, true);
  }

  async suggest(query: SuggestionsQuery): Promise<SearchSuggestions> {
    const exact = await this.findSuggestions(query, false);
    const found = exact.cuisines.length + exact.restaurants.length + exact.dishes.length;
    return found > 0 ? exact : this.findSuggestions(query, true);
  }

  private async findDishes(query: DishSearchQuery, lenient: boolean): Promise<Page<DishResult>> {
    const { search, openNow, vegOnly, sort, page, pageSize } = query;
    const nameMatches = textMatches(Prisma.sql`i.name`, search, lenient);
    const conditions = [
      Prisma.sql`(${nameMatches} OR ${textMatches(Prisma.sql`m.name`, search, lenient)})`,
    ];
    if (openNow) conditions.push(Prisma.sql`"isOpen"`);
    if (vegOnly) conditions.push(Prisma.sql`i.food_type = 'veg'`);

    const order: Record<DishSort, Prisma.Sql> = {
      relevance: Prisma.sql`(${nameMatches}) DESC,
        word_similarity(${search}, i.name) DESC, "distanceMeters"`,
      price_low: Prisma.sql`i.price_paise, "distanceMeters"`,
      price_high: Prisma.sql`i.price_paise DESC, "distanceMeters"`,
    };
    const serving = servingRestaurants(query, { delivered: true });
    const matching = Prisma.sql`${AVAILABLE_DISHES} AND ${Prisma.join(conditions, ' AND ')}`;

    const rows = await this.prisma.$queryRaw<
      (ServingRow & { itemId: string; name: string; slug: string; total: number })[]
    >`
        ${serving} SELECT serving.*, ${WITH_TOTAL}, i.id AS "itemId", r.name, r.slug ${matching}
        ORDER BY "isOpen" DESC, ${order[sort]}, i.name, i.id
        LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`;
    const total = await totalOf(
      rows,
      page,
      () => this.prisma.$queryRaw<{ total: number }[]>`
        ${serving} SELECT count(*)::int AS total ${matching}`,
    );
    const items = await this.prisma.foodItem.findMany({
      where: { id: { in: rows.map((row) => row.itemId) } },
      include: itemParts,
    });
    const byId = new Map(items.map((item) => [item.id, toMenuItem(item)]));
    return {
      page,
      pageSize,
      total,
      items: rows.flatMap((row) => {
        const item = byId.get(row.itemId);
        if (!item) return [];
        const { name, slug, branchId, isOpen, delivers, distanceMeters, average, count } = row;
        return {
          item: { ...item, addons: item.addons.filter((addon) => addon.isAvailable) },
          restaurant: {
            name,
            slug,
            branchId,
            isOpen,
            delivers,
            distanceMeters,
            rating: { average, count },
          },
        };
      }),
    };
  }

  private async findSuggestions(
    query: SuggestionsQuery,
    lenient: boolean,
  ): Promise<SearchSuggestions> {
    const { search } = query;
    const matches = (column: Prisma.Sql) => textMatches(column, search, lenient);
    const closeness = (column: Prisma.Sql) => Prisma.sql`word_similarity(${search}, ${column})`;
    const serving = servingRestaurants(query, { delivered: true });

    const [cuisines, restaurants, dishes] = await Promise.all([
      this.prisma.$queryRaw<SearchSuggestions['cuisines']>`
        SELECT id, name, slug FROM cuisines c
        WHERE is_active AND ${matches(Prisma.sql`c.name`)}
        ORDER BY ${closeness(Prisma.sql`c.name`)} DESC, sort_order LIMIT ${SUGGESTED_CUISINES}`,
      this.prisma.$queryRaw<SearchSuggestions['restaurants']>`
        ${serving} SELECT r.name, r.slug
        FROM serving JOIN restaurants r ON r.id = "restaurantId"
        WHERE ${matches(Prisma.sql`r.name`)}
        ORDER BY ${closeness(Prisma.sql`r.name`)} DESC, "isOpen" DESC, "distanceMeters", r.name
        LIMIT ${SUGGESTED_RESTAURANTS}`,
      this.prisma.$queryRaw<{ name: string; foodType: FoodType }[]>`
        ${serving} SELECT min(i.name) AS name, i.food_type::text AS "foodType"
        ${AVAILABLE_DISHES} AND ${matches(Prisma.sql`i.name`)}
        GROUP BY lower(i.name), i.food_type
        ORDER BY max(${closeness(Prisma.sql`i.name`)}) DESC, count(*) DESC, 1
        LIMIT ${SUGGESTED_DISHES}`,
    ]);
    return { cuisines, restaurants, dishes };
  }
}
