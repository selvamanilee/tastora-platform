import { HttpStatus, Injectable } from '@nestjs/common';
import type { RestaurantStatus } from '@tastora/types';
import { ApiException } from '../common/api-exception';
import { PrismaService } from '../database/prisma.service';
import type { Prisma } from '../generated/prisma/client';

export const notFound = (what: string) =>
  new ApiException(HttpStatus.NOT_FOUND, 'NOT_FOUND', `${what} not found.`);

/**
 * Finds the restaurant a person may manage. Owner endpoints never take a restaurant id: they start
 * here, and look up everything else inside the result. Someone else's data reads as not found.
 */
@Injectable()
export class RestaurantAccessService {
  constructor(private readonly prisma: PrismaService) {}

  async idFor(userId: string): Promise<string> {
    const restaurant = await this.prisma.restaurant.findUnique({
      where: { ownerId: userId },
      select: { id: true },
    });
    if (!restaurant) throw notFound('Restaurant');
    return restaurant.id;
  }
}

/** Reads the status and holds the row, so decisions about it happen one at a time. */
export async function lockStatus(
  tx: Prisma.TransactionClient,
  restaurantId: string,
): Promise<RestaurantStatus> {
  const [row] = await tx.$queryRaw<{ status: RestaurantStatus }[]>`
    SELECT status::text AS status FROM restaurants WHERE id = ${restaurantId}::uuid FOR UPDATE`;
  if (!row) throw notFound('Restaurant');
  return row.status;
}
