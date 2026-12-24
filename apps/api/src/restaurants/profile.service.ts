import { HttpStatus, Injectable } from '@nestjs/common';
import type {
  AttachDocumentInput,
  CreateRestaurantInput,
  UpdateRestaurantInput,
} from '@tastora/schemas';
import type { DocumentType, OwnRestaurant, RestaurantStatus } from '@tastora/types';
import { ApiException } from '../common/api-exception';
import { recordAudit } from '../common/audit';
import { slugify, withRandomSuffix } from '../common/slug';
import { isUniqueViolation } from '../database/errors';
import { PrismaService } from '../database/prisma.service';
import type { Prisma } from '../generated/prisma/client';
import { StorageService } from '../storage/storage.service';
import { documentKey, imageKey, UploadsService } from '../storage/uploads.service';
import { lockStatus, RestaurantAccessService } from './restaurant-access.service';
import { missingSteps, profileParts, toOwnRestaurant } from './views';

/** While the owner is still preparing. Afterwards, what was reviewed must stay as it was. */
const isEditable = (status: RestaurantStatus) => status === 'draft' || status === 'rejected';

@Injectable()
export class ProfileService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: RestaurantAccessService,
    private readonly uploads: UploadsService,
    private readonly storage: StorageService,
  ) {}

  /** Creates a draft and makes its creator a restaurant owner, which covers this restaurant only. */
  async create(ownerId: string, input: CreateRestaurantInput): Promise<OwnRestaurant> {
    const { cuisineIds, ...fields } = input;
    const base = slugify(input.name) || 'restaurant';
    const taken = await this.prisma.restaurant.count({ where: { slug: base } });
    try {
      await this.prisma.$transaction(async (tx) => {
        await this.checkCuisines(tx, cuisineIds);
        const restaurant = await tx.restaurant.create({
          data: {
            ...fields,
            ownerId,
            slug: taken ? withRandomSuffix(base) : base,
            cuisines: { create: [...new Set(cuisineIds)].map((cuisineId) => ({ cuisineId })) },
          },
        });
        const role = await tx.role.findUniqueOrThrow({ where: { name: 'restaurant_owner' } });
        const key = { userId: ownerId, roleId: role.id };
        await tx.userRole.upsert({ where: { userId_roleId: key }, create: key, update: {} });
        await recordAudit(tx, {
          actorId: ownerId,
          action: 'restaurant.registered',
          entityType: 'restaurant',
          entityId: restaurant.id,
        });
      });
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      const existing = await this.prisma.restaurant.count({ where: { ownerId } });
      throw existing
        ? new ApiException(
            HttpStatus.CONFLICT,
            'RESTAURANT_EXISTS',
            'This account already has a restaurant. If you can’t open it, contact support.',
          )
        : new ApiException(HttpStatus.CONFLICT, 'CONFLICT', 'Something changed. Try again.');
    }
    return this.get(ownerId);
  }

  async get(ownerId: string): Promise<OwnRestaurant> {
    const id = await this.access.idFor(ownerId);
    return toOwnRestaurant(
      await this.prisma.restaurant.findUniqueOrThrow({ where: { id }, include: profileParts }),
    );
  }

  async update(ownerId: string, input: UpdateRestaurantInput): Promise<OwnRestaurant> {
    const id = await this.access.idFor(ownerId);
    const { cuisineIds, ...fields } = input;
    await this.prisma.$transaction(async (tx) => {
      const status = await lockStatus(tx, id);
      const current = await tx.restaurant.findUniqueOrThrow({
        where: { id },
        include: { cuisines: true },
      });
      const reviewed = ['name', 'fssaiNumber', 'gstin'] as const;
      if (
        !isEditable(status) &&
        reviewed.some((key) => fields[key] !== undefined && fields[key] !== current[key])
      ) {
        throw new ApiException(
          HttpStatus.CONFLICT,
          'DETAILS_LOCKED',
          'The name, FSSAI number and GSTIN can’t change once they’re sent for approval. Contact support.',
        );
      }
      if (cuisineIds) {
        const kept = current.cuisines.map((c) => c.cuisineId);
        await this.checkCuisines(
          tx,
          cuisineIds.filter((cuisineId) => !kept.includes(cuisineId)),
        );
        await tx.restaurantCuisine.deleteMany({ where: { restaurantId: id } });
        await tx.restaurantCuisine.createMany({
          data: [...new Set(cuisineIds)].map((cuisineId) => ({ restaurantId: id, cuisineId })),
        });
      }
      await tx.restaurant.update({ where: { id }, data: fields });
    });
    return this.get(ownerId);
  }

  async setCover(ownerId: string, uploadId: string | null): Promise<OwnRestaurant> {
    const id = await this.access.idFor(ownerId);
    const coverImageId = uploadId && (await this.uploads.acceptImage(ownerId, uploadId));
    const previous = await this.prisma.$transaction(async (tx) => {
      await lockStatus(tx, id);
      const before = await tx.restaurant.findUniqueOrThrow({ where: { id } });
      await tx.restaurant.update({ where: { id }, data: { coverImageId } });
      return before.coverImageId;
    });
    if (previous) await this.storage.discard(imageKey(previous));
    return this.get(ownerId);
  }

  async setDocument(
    ownerId: string,
    type: DocumentType,
    { uploadId, fileName }: AttachDocumentInput,
  ): Promise<OwnRestaurant> {
    const restaurantId = await this.access.idFor(ownerId);
    const fileId = await this.uploads.acceptDocument(ownerId, uploadId);
    try {
      const previous = await this.prisma.$transaction(async (tx) => {
        if (!isEditable(await lockStatus(tx, restaurantId))) {
          throw new ApiException(
            HttpStatus.CONFLICT,
            'DETAILS_LOCKED',
            'Documents can’t change once they’re sent for approval. Contact support.',
          );
        }
        const where = { restaurantId_type: { restaurantId, type } };
        const before = await tx.restaurantDocument.findUnique({ where });
        const file = { fileId, fileName, status: 'pending' as const, note: null };
        await tx.restaurantDocument.upsert({
          where,
          create: { restaurantId, type, ...file },
          update: { ...file, uploadedAt: new Date() },
        });
        return before?.fileId;
      });
      if (previous) await this.storage.discard(documentKey(previous));
    } catch (error) {
      await this.storage.discard(documentKey(fileId));
      throw error;
    }
    return this.get(ownerId);
  }

  async submit(ownerId: string): Promise<OwnRestaurant> {
    const id = await this.access.idFor(ownerId);
    await this.prisma.$transaction(async (tx) => {
      if (!isEditable(await lockStatus(tx, id))) {
        throw new ApiException(
          HttpStatus.CONFLICT,
          'ALREADY_SUBMITTED',
          'This restaurant has already been sent for approval.',
        );
      }
      const row = await tx.restaurant.findUniqueOrThrow({ where: { id }, include: profileParts });
      const missing = missingSteps(row);
      if (missing.length) {
        throw new ApiException(
          HttpStatus.CONFLICT,
          'SETUP_INCOMPLETE',
          'Finish every step before sending your restaurant for approval.',
          missing,
        );
      }
      await tx.restaurant.update({
        where: { id },
        data: { status: 'in_review', statusReason: null, submittedAt: new Date() },
      });
      await recordAudit(tx, {
        actorId: ownerId,
        action: 'restaurant.submitted',
        entityType: 'restaurant',
        entityId: id,
      });
    });
    return this.get(ownerId);
  }

  private async checkCuisines(tx: Prisma.TransactionClient, ids: string[]): Promise<void> {
    const unique = [...new Set(ids)];
    const active = await tx.cuisine.count({ where: { id: { in: unique }, isActive: true } });
    if (active !== unique.length) {
      throw new ApiException(
        HttpStatus.BAD_REQUEST,
        'INVALID_INPUT',
        'One of these cuisines is no longer offered. Reload and choose again.',
        ['cuisineIds: Choose from the list.'],
      );
    }
  }
}
