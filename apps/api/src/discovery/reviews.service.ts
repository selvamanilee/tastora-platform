import { HttpStatus, Injectable } from '@nestjs/common';
import type { ReviewInput, ReviewPageQuery } from '@tastora/schemas';
import type { CurrentUser, OwnReview, Page, Review } from '@tastora/types';
import { ApiException } from '../common/api-exception';
import { PrismaService } from '../database/prisma.service';
import type { Prisma } from '../generated/prisma/client';
import { notFound } from '../restaurants/restaurant-access.service';
import { discoverable } from './service-area';

const withAuthor = { user: { select: { name: true } } } satisfies Prisma.ReviewInclude;

@Injectable()
export class ReviewsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(restaurantId: string, { page, pageSize }: ReviewPageQuery): Promise<Page<Review>> {
    await this.findRestaurant(restaurantId);
    const where = { restaurantId, hiddenAt: null };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.review.findMany({
        where,
        include: withAuthor,
        orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.review.count({ where }),
    ]);
    return { items: rows.map(toReview), page, pageSize, total };
  }

  async getOwn(userId: string, restaurantId: string): Promise<OwnReview> {
    const review = await this.prisma.review.findUnique({
      where: { restaurantId_userId: { restaurantId, userId } },
      include: withAuthor,
    });
    return {
      review: review && toReview(review),
      hiddenReason: review?.hiddenReason ?? null,
      canReview: review !== null || (await this.hasEaten(userId, restaurantId)),
    };
  }

  /** From people who had an order delivered. Older reviews can still be changed. */
  async save(user: CurrentUser, restaurantId: string, input: ReviewInput): Promise<OwnReview> {
    const { ownerId } = await this.findRestaurant(restaurantId);
    if (ownerId === user.id) {
      throw new ApiException(
        HttpStatus.FORBIDDEN,
        'OWN_RESTAURANT',
        'You can’t review your own restaurant.',
      );
    }
    if (!(await this.getOwn(user.id, restaurantId)).canReview) {
      throw new ApiException(
        HttpStatus.FORBIDDEN,
        'ORDER_REQUIRED',
        'You can review this restaurant once an order from it has been delivered.',
      );
    }
    const review = await this.prisma.review.upsert({
      where: { restaurantId_userId: { restaurantId, userId: user.id } },
      create: { ...input, restaurantId, userId: user.id },
      update: input,
      include: withAuthor,
    });
    // Changing the words does not bring back a review that staff hid.
    return { review: toReview(review), hiddenReason: review.hiddenReason, canReview: true };
  }

  async remove(userId: string, restaurantId: string): Promise<void> {
    await this.prisma.review.deleteMany({ where: { restaurantId, userId } });
  }

  private async hasEaten(userId: string, restaurantId: string): Promise<boolean> {
    const where = { customerId: userId, status: 'delivered', branch: { restaurantId } } as const;
    return (await this.prisma.order.count({ where })) > 0;
  }

  private async findRestaurant(id: string): Promise<{ ownerId: string }> {
    const restaurant = await this.prisma.restaurant.findFirst({
      where: { ...discoverable, id },
      select: { ownerId: true },
    });
    if (!restaurant) throw notFound('Restaurant');
    return restaurant;
  }
}

const toReview = (row: Prisma.ReviewGetPayload<{ include: typeof withAuthor }>): Review => ({
  id: row.id,
  rating: row.rating,
  comment: row.comment,
  // Reviews are public, so they never show a full name.
  authorName: row.user.name?.trim().split(/\s+/)[0] || null,
  updatedAt: row.updatedAt.toISOString(),
});
