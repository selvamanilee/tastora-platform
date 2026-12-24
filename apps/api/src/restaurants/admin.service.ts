import { HttpStatus, Injectable } from '@nestjs/common';
import type { AdminRestaurantListQuery, ReviewDocumentInput } from '@tastora/schemas';
import {
  type AdminRestaurant,
  type AdminRestaurantSummary,
  type Page,
  type RestaurantStatus,
} from '@tastora/types';
import { ApiException } from '../common/api-exception';
import { recordAudit } from '../common/audit';
import { PrismaService } from '../database/prisma.service';
import type { Prisma } from '../generated/prisma/client';
import { StorageService } from '../storage/storage.service';
import { documentKey } from '../storage/uploads.service';
import { lockStatus, notFound } from './restaurant-access.service';
import {
  currentMenu,
  missingSteps,
  profileParts,
  toBranch,
  toMenuCategory,
  toOwnRestaurant,
} from './views';

const DECISIONS = {
  approve: { from: 'in_review', to: 'approved' },
  reject: { from: 'in_review', to: 'rejected' },
  suspend: { from: 'approved', to: 'suspended' },
  reinstate: { from: 'suspended', to: 'approved' },
} as const satisfies Record<string, { from: RestaurantStatus; to: RestaurantStatus }>;
export type Decision = keyof typeof DECISIONS;

const conflict = (code: string, message: string) =>
  new ApiException(HttpStatus.CONFLICT, code, message);

@Injectable()
export class AdminRestaurantsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  async list(query: AdminRestaurantListQuery): Promise<Page<AdminRestaurantSummary>> {
    const { status, search, page, pageSize } = query;
    const contains = { contains: search, mode: 'insensitive' as const };
    const where: Prisma.RestaurantWhereInput = {
      status,
      ...(search && {
        OR: [
          { name: contains },
          { fssaiNumber: contains },
          { owner: { OR: [{ name: contains }, { email: contains }, { phone: contains }] } },
        ],
      }),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.restaurant.findMany({
        where,
        include: { owner: true },
        // The one that has waited longest comes first.
        orderBy:
          status === 'in_review'
            ? [{ submittedAt: 'asc' }, { id: 'asc' }]
            : [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.restaurant.count({ where }),
    ]);
    const items = rows.map((row) => ({
      id: row.id,
      name: row.name,
      status: row.status,
      ownerName: row.owner.name,
      ownerContact: row.owner.email ?? row.owner.phone,
      submittedAt: row.submittedAt?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(),
    }));
    return { items, page, pageSize, total };
  }

  async get(id: string): Promise<AdminRestaurant> {
    const row = await this.prisma.restaurant.findUnique({
      where: { id },
      include: { ...profileParts, owner: true, categories: currentMenu },
    });
    if (!row) throw notFound('Restaurant');
    const { owner } = row;
    return {
      ...toOwnRestaurant(row),
      owner: { id: owner.id, name: owner.name, email: owner.email, phone: owner.phone },
      submittedAt: row.submittedAt?.toISOString() ?? null,
      branches: row.branches.map(toBranch),
      menu: row.categories.map(toMenuCategory),
    };
  }

  async decide(
    actorId: string,
    id: string,
    decision: Decision,
    reason: string | null = null,
  ): Promise<AdminRestaurant> {
    const { from, to } = DECISIONS[decision];
    await this.prisma.$transaction(async (tx) => {
      const status = await lockStatus(tx, id);
      if (status !== from) {
        throw conflict(
          'STATUS_CHANGED',
          'This restaurant’s status has changed. Reload to see where it stands.',
        );
      }
      if (decision === 'approve') await checkReady(tx, id);
      await tx.restaurant.update({ where: { id }, data: { status: to, statusReason: reason } });
      await recordAudit(tx, {
        actorId,
        action: `restaurant.${to === 'approved' && from === 'suspended' ? 'reinstated' : to}`,
        entityType: 'restaurant',
        entityId: id,
        details: reason ? { reason } : {},
      });
    });
    return this.get(id);
  }

  async reviewDocument(
    actorId: string,
    id: string,
    documentId: string,
    review: ReviewDocumentInput,
  ): Promise<AdminRestaurant> {
    const note = review.status === 'rejected' ? review.note : null;
    await this.prisma.$transaction(async (tx) => {
      if ((await lockStatus(tx, id)) !== 'in_review') {
        throw conflict(
          'NOT_IN_REVIEW',
          'Documents can be checked only while a restaurant is in review.',
        );
      }
      const { count } = await tx.restaurantDocument.updateMany({
        where: { id: documentId, restaurantId: id },
        data: { status: review.status, note },
      });
      if (!count) throw notFound('Document');
      await recordAudit(tx, {
        actorId,
        action: `restaurant.document_${review.status}`,
        entityType: 'restaurant',
        entityId: id,
        details: { documentId, ...(note && { note }) },
      });
    });
    return this.get(id);
  }

  /** These are identity papers, so each time one is opened is recorded. */
  async openDocument(actorId: string, id: string, documentId: string): Promise<{ url: string }> {
    const document = await this.prisma.restaurantDocument.findFirst({
      where: { id: documentId, restaurantId: id },
    });
    if (!document) throw notFound('Document');
    await recordAudit(this.prisma, {
      actorId,
      action: 'restaurant.document_opened',
      entityType: 'restaurant',
      entityId: id,
      details: { documentId, type: document.type },
    });
    const url = await this.storage.downloadLink(documentKey(document.fileId), document.fileName);
    return { url };
  }
}

async function checkReady(tx: Prisma.TransactionClient, id: string): Promise<void> {
  const row = await tx.restaurant.findUniqueOrThrow({ where: { id }, include: profileParts });
  if (row.documents.some((document) => document.status !== 'verified')) {
    throw conflict('DOCUMENTS_NOT_VERIFIED', 'Verify every document before approving.');
  }
  // The owner may have removed a branch or the menu while waiting.
  const missing = missingSteps(row);
  if (missing.length) {
    throw new ApiException(
      HttpStatus.CONFLICT,
      'SETUP_INCOMPLETE',
      'This restaurant no longer has everything it needs. Send it back with a reason.',
      missing,
    );
  }
}
