import { HttpStatus, Injectable } from '@nestjs/common';
import type { AdminDeliveryPartnerListQuery, ReviewDocumentInput } from '@tastora/schemas';
import type {
  AdminDeliveryPartner,
  AdminDeliveryPartnerSummary,
  DeliveryPartnerStatus,
  Page,
} from '@tastora/types';
import { ApiException } from '../common/api-exception';
import { recordAudit } from '../common/audit';
import { PrismaService } from '../database/prisma.service';
import { AssignmentsService } from '../ordering/assignments.service';
import type { Prisma } from '../generated/prisma/client';
import { notFound } from '../restaurants/restaurant-access.service';
import { StorageService } from '../storage/storage.service';
import { documentKey } from '../storage/uploads.service';
import { PartnerAccountsService } from './accounts.service';
import { DeliveryJobsService } from './jobs.service';
import { lockPartner } from './partner-access';
import { missingDocuments, partnerParts, toOwnPartner } from './views';

type Tx = Prisma.TransactionClient;

const DECISIONS = {
  approve: { from: 'in_review', to: 'approved', action: 'approved' },
  reject: { from: 'in_review', to: 'rejected', action: 'rejected' },
  suspend: { from: 'approved', to: 'suspended', action: 'suspended' },
  reinstate: { from: 'suspended', to: 'approved', action: 'reinstated' },
} as const satisfies Record<
  string,
  { from: DeliveryPartnerStatus; to: DeliveryPartnerStatus; action: string }
>;
export type PartnerDecision = keyof typeof DECISIONS;

const ENTITY = 'delivery_partner';
const conflict = (code: string, message: string) =>
  new ApiException(HttpStatus.CONFLICT, code, message);

@Injectable()
export class AdminDeliveryPartnersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly assignments: AssignmentsService,
    private readonly storage: StorageService,
    private readonly jobs: DeliveryJobsService,
    private readonly accounts: PartnerAccountsService,
  ) {}

  async list(query: AdminDeliveryPartnerListQuery): Promise<Page<AdminDeliveryPartnerSummary>> {
    const { status, search, page, pageSize } = query;
    const contains = { contains: search, mode: 'insensitive' as const };
    const where: Prisma.DeliveryPartnerWhereInput = {
      status,
      ...(search && {
        OR: [
          { vehicleNumber: contains },
          { user: { OR: [{ name: contains }, { email: contains }, { phone: contains }] } },
        ],
      }),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.deliveryPartner.findMany({
        where,
        include: { user: true },
        // The one that has waited longest comes first.
        orderBy:
          status === 'in_review'
            ? [{ submittedAt: 'asc' }, { id: 'asc' }]
            : [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.deliveryPartner.count({ where }),
    ]);
    const items = rows.map(({ user, ...row }) => ({
      id: row.id,
      name: user.name,
      contact: user.phone ?? user.email,
      vehicle: row.vehicle,
      status: row.status,
      isOnline: row.isOnline,
      submittedAt: row.submittedAt?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(),
    }));
    return { items, page, pageSize, total };
  }

  async get(id: string): Promise<AdminDeliveryPartner> {
    const row = await this.prisma.deliveryPartner.findUnique({
      where: { id },
      include: { ...partnerParts, user: true },
    });
    if (!row) throw notFound('Delivery partner');
    const { user } = row;
    return {
      ...toOwnPartner(row),
      person: { id: user.id, name: user.name, email: user.email, phone: user.phone },
      submittedAt: row.submittedAt?.toISOString() ?? null,
      earned: await this.jobs.earned(id),
      account: await this.accounts.get(id),
    };
  }

  async decide(
    actorId: string,
    id: string,
    decision: PartnerDecision,
    reason: string | null = null,
  ): Promise<AdminDeliveryPartner> {
    const { from, to, action } = DECISIONS[decision];
    await this.prisma.$transaction(async (tx) => {
      if ((await lockPartner(tx, id)).status !== from) {
        throw conflict('STATUS_CHANGED', 'This partner’s status has changed. Reload to see it.');
      }
      if (decision === 'approve') await checkReady(tx, id);
      await tx.deliveryPartner.update({
        where: { id },
        data: { status: to, statusReason: reason, isOnline: false },
      });
      if (decision === 'suspend') {
        // Someone else collects it. What is already on its way still has to arrive.
        const open = { partnerId: id, status: { in: ['offered' as const, 'accepted' as const] } };
        await this.assignments.end(tx, open, 'released');
      }
      await this.audit(tx, actorId, id, action, reason ? { reason } : {});
    });
    return this.get(id);
  }

  async reviewDocument(
    actorId: string,
    id: string,
    documentId: string,
    review: ReviewDocumentInput,
  ): Promise<AdminDeliveryPartner> {
    const note = review.status === 'rejected' ? review.note : null;
    await this.prisma.$transaction(async (tx) => {
      if ((await lockPartner(tx, id)).status !== 'in_review') {
        throw conflict(
          'NOT_IN_REVIEW',
          'Documents can be checked only while an application is in review.',
        );
      }
      const { count } = await tx.deliveryDocument.updateMany({
        where: { id: documentId, partnerId: id },
        data: { status: review.status, note },
      });
      if (!count) throw notFound('Document');
      await this.audit(tx, actorId, id, `document_${review.status}`, {
        documentId,
        ...(note && { note }),
      });
    });
    return this.get(id);
  }

  /** These are identity papers, so each time one is opened is recorded. */
  async openDocument(actorId: string, id: string, documentId: string): Promise<{ url: string }> {
    const document = await this.prisma.deliveryDocument.findFirst({
      where: { id: documentId, partnerId: id },
    });
    if (!document) throw notFound('Document');
    await this.audit(this.prisma, actorId, id, 'document_opened', {
      documentId,
      type: document.type,
    });
    const url = await this.storage.downloadLink(documentKey(document.fileId), document.fileName);
    return { url };
  }

  private audit(tx: Tx, actorId: string, id: string, action: string, details: object) {
    return recordAudit(tx, {
      actorId,
      action: `${ENTITY}.${action}`,
      entityType: ENTITY,
      entityId: id,
      details: { ...details },
    });
  }
}

async function checkReady(tx: Tx, id: string): Promise<void> {
  const row = await tx.deliveryPartner.findUniqueOrThrow({
    where: { id },
    include: partnerParts,
  });
  if (missingDocuments(row).length || row.documents.some((d) => d.status !== 'verified')) {
    throw conflict('DOCUMENTS_NOT_VERIFIED', 'Verify every document before approving.');
  }
}
