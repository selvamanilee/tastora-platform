import { Injectable } from '@nestjs/common';
import type { Cuisine } from '@tastora/types';
import { PrismaService } from '../database/prisma.service';

@Injectable()
export class CuisinesService {
  constructor(private readonly prisma: PrismaService) {}

  listActive(): Promise<Cuisine[]> {
    return this.prisma.cuisine.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      select: { id: true, name: true, slug: true },
    });
  }
}
