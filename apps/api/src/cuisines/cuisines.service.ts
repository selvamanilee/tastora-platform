import { HttpStatus, Injectable } from '@nestjs/common';
import type { UpdateCuisineInput } from '@tastora/schemas';
import type { AdminCuisine, Cuisine } from '@tastora/types';
import { ApiException } from '../common/api-exception';
import { recordAudit } from '../common/audit';
import { slugify, withRandomSuffix } from '../common/slug';
import { isUniqueViolation } from '../database/errors';
import { PrismaService } from '../database/prisma.service';

const inOrder = [{ sortOrder: 'asc' as const }, { name: 'asc' as const }];
const publicFields = { id: true, name: true, slug: true } as const;
const adminFields = { ...publicFields, sortOrder: true, isActive: true } as const;
/** Leaves room to move something in between. */
const ORDER_STEP = 10;

@Injectable()
export class CuisinesService {
  constructor(private readonly prisma: PrismaService) {}

  listActive(): Promise<Cuisine[]> {
    return this.prisma.cuisine.findMany({
      where: { isActive: true },
      orderBy: inOrder,
      select: publicFields,
    });
  }

  listAll(): Promise<AdminCuisine[]> {
    return this.prisma.cuisine.findMany({ orderBy: inOrder, select: adminFields });
  }

  create(actorId: string, name: string): Promise<AdminCuisine> {
    return this.save(async () => {
      const last = await this.prisma.cuisine.aggregate({ _max: { sortOrder: true } });
      return this.prisma.$transaction(async (tx) => {
        const cuisine = await tx.cuisine.create({
          data: {
            name,
            slug: slugify(name) || withRandomSuffix('cuisine'),
            sortOrder: (last._max.sortOrder ?? 0) + ORDER_STEP,
          },
          select: adminFields,
        });
        await recordAudit(tx, {
          actorId,
          action: 'cuisine.created',
          entityType: 'cuisine',
          entityId: cuisine.id,
          details: { name },
        });
        return cuisine;
      });
    });
  }

  update(actorId: string, id: string, input: UpdateCuisineInput): Promise<AdminCuisine> {
    return this.save(() =>
      this.prisma.$transaction(async (tx) => {
        const before = await tx.cuisine.findUnique({ where: { id }, select: adminFields });
        if (!before)
          throw new ApiException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Cuisine not found.');
        const after = await tx.cuisine.update({ where: { id }, data: input, select: adminFields });
        await recordAudit(tx, {
          actorId,
          action: 'cuisine.updated',
          entityType: 'cuisine',
          entityId: id,
          details: { before: { ...before }, after: { ...after } },
        });
        return after;
      }),
    );
  }

  private async save(work: () => Promise<AdminCuisine>): Promise<AdminCuisine> {
    try {
      return await work();
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      throw new ApiException(
        HttpStatus.CONFLICT,
        'CUISINE_EXISTS',
        'There is already a cuisine with this name.',
      );
    }
  }
}
