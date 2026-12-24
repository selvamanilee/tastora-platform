import { HttpStatus, Injectable } from '@nestjs/common';
import type { AddressInput } from '@tastora/schemas';
import type { Address } from '@tastora/types';
import { ApiException } from '../common/api-exception';
import { PrismaService } from '../database/prisma.service';
import type { Address as AddressRow } from '../generated/prisma/client';
import { notFound } from '../restaurants/restaurant-access.service';
import { metersBetween } from './distance';

const MAX_ADDRESSES = 20;
/** Wide, because known positions of PIN codes are approximate. */
const MAX_FROM_PIN_METERS = 40_000;

/** Every query includes the user id, so someone else's address reads as not found. */
@Injectable()
export class AddressesService {
  constructor(private readonly prisma: PrismaService) {}

  /** The latest first. */
  async list(userId: string): Promise<Address[]> {
    const rows = await this.prisma.address.findMany({
      where: { userId },
      orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
    });
    return rows.map(toAddress);
  }

  async create(userId: string, input: AddressInput): Promise<Address> {
    await this.checkPosition(input);
    if ((await this.prisma.address.count({ where: { userId } })) >= MAX_ADDRESSES) {
      throw new ApiException(
        HttpStatus.CONFLICT,
        'TOO_MANY_ADDRESSES',
        `You can keep ${MAX_ADDRESSES} addresses. Remove one first.`,
      );
    }
    return toAddress(await this.prisma.address.create({ data: { ...input, userId } }));
  }

  async update(userId: string, id: string, input: AddressInput): Promise<Address> {
    await this.checkPosition(input);
    const { count } = await this.prisma.address.updateMany({ where: { id, userId }, data: input });
    if (!count) throw notFound('Address');
    return toAddress(await this.prisma.address.findUniqueOrThrow({ where: { id } }));
  }

  /** Orders keep their own copy. */
  async remove(userId: string, id: string): Promise<void> {
    const { count } = await this.prisma.address.deleteMany({ where: { id, userId } });
    if (!count) throw notFound('Address');
  }

  /** The delivery fee depends on the position, so it has to agree with the PIN code. */
  private async checkPosition(input: AddressInput): Promise<void> {
    const known = await this.prisma.place.findMany({ where: { pincode: input.pincode } });
    if (known.length === 0) return;
    if (known.some((place) => metersBetween(place, input) <= MAX_FROM_PIN_METERS)) return;
    throw new ApiException(
      HttpStatus.BAD_REQUEST,
      'POSITION_MISMATCH',
      'This PIN code is far from the position you chose. Check both.',
    );
  }
}

export const toAddress = (row: AddressRow): Address => ({
  id: row.id,
  label: row.label,
  unit: row.unit,
  street: row.street,
  landmark: row.landmark,
  city: row.city,
  state: row.state,
  pincode: row.pincode,
  latitude: row.latitude,
  longitude: row.longitude,
});
