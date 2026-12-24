import { AssignmentsService } from '../ordering/assignments.service';
import { HttpStatus, Injectable } from '@nestjs/common';
import type { AttachDocumentInput, DeliveryPartnerInput } from '@tastora/schemas';
import type { DeliveryDocumentType, OwnDeliveryPartner } from '@tastora/types';
import { ApiException } from '../common/api-exception';
import { recordAudit } from '../common/audit';
import { isUniqueViolation } from '../database/errors';
import { PrismaService } from '../database/prisma.service';
import type { DeliveryPartner, Prisma } from '../generated/prisma/client';
import { StorageService } from '../storage/storage.service';
import { documentKey, UploadsService } from '../storage/uploads.service';
import { lockPartner, partnerOf } from './partner-access';
import { missingDocuments, partnerParts, toOwnPartner } from './views';

const conflict = (code: string, message: string, details?: string[]) =>
  new ApiException(HttpStatus.CONFLICT, code, message, details);

/** How someone becomes a delivery partner, and whether they want work right now. */
@Injectable()
export class DeliveryPartnersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly assignments: AssignmentsService,
    private readonly uploads: UploadsService,
    private readonly storage: StorageService,
  ) {}

  /** Creates a draft and gives the role, which covers this person's own profile and jobs only. */
  async create(userId: string, input: DeliveryPartnerInput): Promise<OwnDeliveryPartner> {
    try {
      await this.prisma.$transaction(async (tx) => {
        const partner = await tx.deliveryPartner.create({ data: { ...input, userId } });
        const role = await tx.role.findUniqueOrThrow({ where: { name: 'delivery_partner' } });
        const key = { userId, roleId: role.id };
        await tx.userRole.upsert({ where: { userId_roleId: key }, create: key, update: {} });
        await recordAudit(tx, {
          actorId: userId,
          action: 'delivery_partner.registered',
          entityType: 'delivery_partner',
          entityId: partner.id,
        });
      });
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      throw conflict('PARTNER_EXISTS', 'This account is already registered for deliveries.');
    }
    return this.get(userId);
  }

  async get(userId: string): Promise<OwnDeliveryPartner> {
    const { id } = await partnerOf(this.prisma, userId);
    const where = { id };
    return toOwnPartner(
      await this.prisma.deliveryPartner.findUniqueOrThrow({ where, include: partnerParts }),
    );
  }

  async update(userId: string, input: DeliveryPartnerInput): Promise<OwnDeliveryPartner> {
    await this.edit(userId, (tx, { id }) =>
      tx.deliveryPartner.update({ where: { id }, data: input }),
    );
    return this.get(userId);
  }

  async setDocument(
    userId: string,
    type: DeliveryDocumentType,
    { uploadId, fileName }: AttachDocumentInput,
  ): Promise<OwnDeliveryPartner> {
    await partnerOf(this.prisma, userId);
    const fileId = await this.uploads.acceptDocument(userId, uploadId);
    try {
      const previous = await this.edit(userId, async (tx, { id: partnerId }) => {
        const where = { partnerId_type: { partnerId, type } };
        const before = await tx.deliveryDocument.findUnique({ where });
        const file = { fileId, fileName, status: 'pending' as const, note: null };
        await tx.deliveryDocument.upsert({
          where,
          create: { partnerId, type, ...file },
          update: { ...file, uploadedAt: new Date() },
        });
        return before?.fileId;
      });
      if (previous) await this.storage.discard(documentKey(previous));
    } catch (error) {
      await this.storage.discard(documentKey(fileId));
      throw error;
    }
    return this.get(userId);
  }

  async submit(userId: string): Promise<OwnDeliveryPartner> {
    await this.edit(userId, async (tx, { id }) => {
      const { user, ...partner } = await tx.deliveryPartner.findUniqueOrThrow({
        where: { id },
        include: { ...partnerParts, user: true },
      });
      // Restaurants and customers call this number and look for this name.
      if (!user.phone || !user.name) {
        throw conflict(
          'CONTACT_REQUIRED',
          'Add your name and mobile number to your account before you apply.',
        );
      }
      const missing = missingDocuments(partner);
      if (missing.length) {
        throw conflict('SETUP_INCOMPLETE', 'Upload every document before you apply.', missing);
      }
      await tx.deliveryPartner.update({
        where: { id },
        data: { status: 'in_review', statusReason: null, submittedAt: new Date() },
      });
      await recordAudit(tx, {
        actorId: userId,
        action: 'delivery_partner.submitted',
        entityType: 'delivery_partner',
        entityId: id,
      });
    });
    return this.get(userId);
  }

  /** Going offline stops new offers. A job that was accepted goes on. */
  async setAvailability(userId: string, isOnline: boolean): Promise<OwnDeliveryPartner> {
    const { id } = await partnerOf(this.prisma, userId);
    await this.prisma.$transaction(async (tx) => {
      const { status } = await lockPartner(tx, id);
      if (isOnline && status !== 'approved') {
        throw conflict('NOT_APPROVED', 'You can go online once your application is approved.');
      }
      await tx.deliveryPartner.update({ where: { id }, data: { isOnline, missedOffers: 0 } });
      if (!isOnline) {
        await this.assignments.end(tx, { partnerId: id, status: 'offered' }, 'declined');
      }
    });
    return this.get(userId);
  }

  /** Runs `work` while the application is still being prepared. Later, what was reviewed stays. */
  private async edit<T>(
    userId: string,
    work: (tx: Prisma.TransactionClient, partner: DeliveryPartner) => Promise<T>,
  ): Promise<T> {
    const { id } = await partnerOf(this.prisma, userId);
    return this.prisma.$transaction(async (tx) => {
      const partner = await lockPartner(tx, id);
      if (partner.status !== 'draft' && partner.status !== 'rejected') {
        throw conflict(
          'DETAILS_LOCKED',
          'Your application can’t change once it’s sent. Contact support.',
        );
      }
      return work(tx, partner);
    });
  }
}
