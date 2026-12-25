import { type LocationQuery, EARTH_DIAMETER_METERS } from '@tastora/schemas';
import type { Rating, Service } from '@tastora/types';
import { Prisma } from '../generated/prisma/client';

/** The one rule for what the public can see. `servingRestaurants` applies the same one in SQL. */
export const discoverable = {
  status: 'approved',
  branches: { some: { deletedAt: null } },
} satisfies Prisma.RestaurantWhereInput;

/** What a query built on `servingRestaurants` can select. */
export interface ServingRow extends Service, Rating {
  restaurantId: string;
  typicalPricePaise: number | null;
  isPureVeg: boolean;
}

export interface ServingScope {
  /** Only these restaurants. */
  ids?: string[];
  /** Only what is delivered to the location. Without a location this leaves nothing out. */
  delivered?: boolean;
  at?: Date;
}

const hasPosition = ({ latitude }: LocationQuery) => latitude !== undefined;

function distanceTo({ latitude, longitude }: LocationQuery): Prisma.Sql {
  if (latitude === undefined || longitude === undefined) return Prisma.sql`NULL::float8`;
  return Prisma.sql`${EARTH_DIAMETER_METERS}::float8 * asin(sqrt(least(1,
    power(sin(radians(b.latitude - ${latitude}::float8) / 2), 2) +
    cos(radians(${latitude}::float8)) * cos(radians(b.latitude)) *
      power(sin(radians(b.longitude - ${longitude}::float8) / 2), 2))))`;
}

/**
 * Starts a query with `serving`: every public restaurant, each represented by the branch that suits
 * the location best. That is one that delivers there, then an open one, then the nearest.
 *
 * Whether a branch is open repeats `isOpenAt` from `@tastora/schemas`, because lists are filtered
 * and paged here. A test holds the two together.
 *
 * The scope is applied first, so that opening hours, ratings and prices are worked out for few.
 */
export const servingRestaurants = (
  location: LocationQuery,
  { ids, delivered = false, at = new Date() }: ServingScope = {},
) => Prisma.sql`
  WITH clock AS (
    SELECT t::date AS today,
           extract(dow FROM t)::int AS day,
           extract(hour FROM t)::int * 60 + extract(minute FROM t)::int AS minute
    FROM (SELECT ${at.toISOString()}::timestamptz AT TIME ZONE 'Asia/Kolkata' AS t) AS local
  ),
  branch AS (
    SELECT b.id, b.restaurant_id, b.delivery_radius_meters,
      away.distance,
      b.is_accepting_orders AND EXISTS (
        SELECT 1 FROM operating_hours h, clock c
        WHERE h.branch_id = b.id AND (
          (h.day = c.day AND c.minute >= h.opens_at
            AND (h.closes_at <= h.opens_at OR c.minute < h.closes_at)
            AND NOT EXISTS (SELECT 1 FROM branch_holidays d
                            WHERE d.branch_id = b.id AND d.date = c.today))
          OR (h.closes_at <= h.opens_at AND h.day = (c.day + 6) % 7 AND c.minute < h.closes_at
            AND NOT EXISTS (SELECT 1 FROM branch_holidays d
                            WHERE d.branch_id = b.id AND d.date = c.today - 1))
        )
      ) AS is_open
    FROM restaurant_branches b
    JOIN restaurants r ON r.id = b.restaurant_id
    CROSS JOIN LATERAL (SELECT ${distanceTo(location)} AS distance) AS away
    WHERE r.status = 'approved' AND b.deleted_at IS NULL
      AND ${ids ? Prisma.sql`r.id = ANY(${ids}::uuid[])` : Prisma.sql`TRUE`}
      AND ${delivered && hasPosition(location) ? Prisma.sql`away.distance <= b.delivery_radius_meters` : Prisma.sql`TRUE`}
  ),
  best AS (
    SELECT DISTINCT ON (restaurant_id)
      restaurant_id, id AS branch_id, is_open, distance,
      distance <= delivery_radius_meters AS delivers
    FROM branch
    ORDER BY restaurant_id, (distance <= delivery_radius_meters) DESC, is_open DESC, distance, id
  ),
  serving AS (
    SELECT best.restaurant_id AS "restaurantId", best.branch_id AS "branchId",
      best.is_open AS "isOpen", best.delivers, round(best.distance)::int AS "distanceMeters",
      review.average, review.count, menu.price AS "typicalPricePaise",
      coalesce(menu.is_pure_veg, false) AS "isPureVeg"
    FROM best
    CROSS JOIN LATERAL (
      SELECT round(avg(rating), 1)::float8 AS average, count(*)::int AS count
      FROM reviews WHERE restaurant_id = best.restaurant_id AND hidden_at IS NULL
    ) AS review
    CROSS JOIN LATERAL (
      SELECT percentile_disc(0.5) WITHIN GROUP (ORDER BY price_paise) AS price,
             bool_and(food_type = 'veg') AS is_pure_veg
      FROM food_items WHERE restaurant_id = best.restaurant_id AND deleted_at IS NULL
    ) AS menu
  )`;

/**
 * The total comes with each row, so that restaurants are not gone through a second time to count
 * them. A page past the end has no row to carry it, and is the only one that counts separately.
 */
export const WITH_TOTAL = Prisma.sql`count(*) OVER ()::int AS total`;

export async function totalOf(
  rows: { total: number }[],
  page: number,
  count: () => Promise<{ total: number }[]>,
): Promise<number> {
  if (rows[0] || page === 1) return rows[0]?.total ?? 0;
  return (await count())[0]?.total ?? 0;
}

/** `lenient` also accepts typing mistakes. Use it only when nothing contains the text. */
export function textMatches(column: Prisma.Sql, text: string, lenient: boolean): Prisma.Sql {
  // High enough to tell “rice” from “spice”, low enough to find “biryani” from “briyani”.
  return lenient
    ? Prisma.sql`word_similarity(${text}, ${column}) >= 0.35`
    : Prisma.sql`strpos(lower(${column}), lower(${text})) > 0`;
}
