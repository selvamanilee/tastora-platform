import { Injectable } from '@nestjs/common';
import type { LocationQuery } from '@tastora/schemas';
import type { PublicRestaurantSummary } from '@tastora/types';
import { PrismaService } from '../database/prisma.service';
import { notFound } from '../restaurants/restaurant-access.service';
import { PublicRestaurantsService } from './public-restaurants.service';
import { discoverable } from './service-area';

/** More than anyone keeps by hand; it bounds what one account can make the server load. */
const MAX_LISTED = 200;

@Injectable()
export class FavouritesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly restaurants: PublicRestaurantsService,
  ) {}

  /** The latest first, including those that do not deliver to the location. */
  async list(userId: string, location: LocationQuery): Promise<PublicRestaurantSummary[]> {
    const rows = await this.prisma.favourite.findMany({
      where: { userId, restaurant: discoverable },
      orderBy: [{ createdAt: 'desc' }, { restaurantId: 'asc' }],
      take: MAX_LISTED,
      select: { restaurantId: true },
    });
    return this.restaurants.summaries(
      rows.map((row) => row.restaurantId),
      location,
    );
  }

  async add(userId: string, restaurantId: string): Promise<void> {
    const restaurant = await this.prisma.restaurant.findFirst({
      where: { ...discoverable, id: restaurantId },
      select: { id: true },
    });
    if (!restaurant) throw notFound('Restaurant');
    await this.prisma.favourite.createMany({
      data: { userId, restaurantId },
      skipDuplicates: true,
    });
  }

  async remove(userId: string, restaurantId: string): Promise<void> {
    await this.prisma.favourite.deleteMany({ where: { userId, restaurantId } });
  }
}
