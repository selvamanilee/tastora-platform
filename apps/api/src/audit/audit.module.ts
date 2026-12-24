import { Controller, Get, Injectable, Module } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { type AuditListQuery, auditListQuerySchema, auditPageSchema } from '@tastora/schemas';
import type { AuditEntry, Page } from '@tastora/types';
import { RequirePermission } from '../auth/access.decorators';
import { inDays } from '../common/india';
import { matchingPerson } from '../common/search';
import { ApiContract, ValidQuery } from '../common/zod';
import { PrismaService } from '../database/prisma.service';
import type { Prisma } from '../generated/prisma/client';

/** Reads what `recordAudit` wrote. Nothing here changes it, and the database refuses updates. */
@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  /** The latest first. */
  async list(query: AuditListQuery): Promise<Page<AuditEntry>> {
    const { search, entityType, entityId, from, to, page, pageSize } = query;
    const where: Prisma.AuditLogWhereInput = {
      entityType,
      entityId,
      createdAt: inDays({ from, to }),
      ...(search && { actor: matchingPerson(search) }),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.auditLog.findMany({
        where,
        include: { actor: { select: { name: true, email: true, phone: true } } },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.auditLog.count({ where }),
    ]);
    return {
      items: rows.map(({ actor, details, createdAt, ...row }) => ({
        ...row,
        actorName: actor && (actor.name ?? actor.email ?? actor.phone),
        details: details as Record<string, unknown>,
        createdAt: createdAt.toISOString(),
      })),
      page,
      pageSize,
      total,
    };
  }
}

@ApiTags('Admin: audit log')
@ApiBearerAuth()
@Controller('admin/audit-log')
export class AuditController {
  constructor(private readonly audit: AuditService) {}

  @Get()
  @RequirePermission('audit:read')
  @ApiOperation({ summary: 'What staff did, the latest first' })
  @ApiContract({ query: auditListQuerySchema, response: auditPageSchema })
  list(@ValidQuery(auditListQuerySchema) query: AuditListQuery) {
    return this.audit.list(query);
  }
}

@Module({ controllers: [AuditController], providers: [AuditService] })
export class AuditModule {}
