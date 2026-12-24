import { Injectable } from '@nestjs/common';
import type { AdminReviewListQuery } from '@tastora/schemas';
import type { AdminReview, Page } from '@tastora/types';
import { recordAudit } from '../common/audit';
import { containing } from '../common/search';
import { PrismaService } from '../database/prisma.service';
import type { Prisma } from '../generated/prisma/client';
import { notFound } from '../restaurants/restaurant-access.service';

const parts = {
  user: { select: { name: true } },
  restaurant: { select: { name: true } },
} satisfies Prisma.ReviewInclude;
type Row = Prisma.ReviewGetPayload<{ include: typeof parts }>;

@Injectable()
export class AdminReviewsService {
  constructor(private readonly prisma: PrismaService) {}

  /** The latest first. */
  async list(query: AdminReviewListQuery): Promise<Page<AdminReview>> {
    const { search, isHidden, page, pageSize } = query;
    const text = containing(search);
    const where: Prisma.ReviewWhereInput = {
      ...(isHidden && { hiddenAt: isHidden === 'true' ? { not: null } : null }),
      ...(search && {
        OR: [{ comment: text }, { restaurant: { name: text } }, { user: { name: text } }],
      }),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.review.findMany({
        where,
        include: parts,
        orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.review.count({ where }),
    ]);
    return { items: rows.map(toAdminReview), page, pageSize, total };
  }

  /** With a reason it disappears from the restaurant's page and rating. Without one it is back. */
  async setHidden(actorId: string, id: string, reason: string | null): Promise<AdminReview> {
    return this.prisma.$transaction(async (tx) => {
      const before = await tx.review.findUnique({ where: { id } });
      if (!before) throw notFound('Review');
      const row = await tx.review.update({
        where: { id },
        data: {
          hiddenAt: reason ? new Date() : null,
          hiddenReason: reason,
          // Staff did not write it, so its date stays.
          updatedAt: before.updatedAt,
        },
        include: parts,
      });
      await recordAudit(tx, {
        actorId,
        action: reason ? 'review.hidden' : 'review.shown',
        entityType: 'review',
        entityId: id,
        details: reason ? { reason, comment: before.comment } : {},
      });
      return toAdminReview(row);
    });
  }
}

const toAdminReview = (row: Row): AdminReview => ({
  id: row.id,
  restaurantName: row.restaurant.name,
  authorName: row.user.name,
  rating: row.rating,
  comment: row.comment,
  updatedAt: row.updatedAt.toISOString(),
  hiddenReason: row.hiddenReason,
});
