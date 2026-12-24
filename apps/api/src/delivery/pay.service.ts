import { Injectable } from '@nestjs/common';
import type { DeliveryPay } from '@tastora/types';
import { recordAudit, SETTINGS_ID } from '../common/audit';
import { PrismaService } from '../database/prisma.service';
import type { DeliverySettings, Prisma } from '../generated/prisma/client';
import { byDistance } from '../ordering/pricing';

const ONLY_ROW = { id: 1 };

@Injectable()
export class DeliveryPayService {
  constructor(private readonly prisma: PrismaService) {}

  async get(tx: Prisma.TransactionClient = this.prisma): Promise<DeliveryPay> {
    return toPay(await tx.deliverySettings.findUniqueOrThrow({ where: ONLY_ROW }));
  }

  /** Applies to offers made from now on. */
  async update(actorId: string, input: DeliveryPay): Promise<DeliveryPay> {
    return this.prisma.$transaction(async (tx) => {
      const before = await this.get(tx);
      const after = toPay(await tx.deliverySettings.update({ where: ONLY_ROW, data: input }));
      await recordAudit(tx, {
        actorId,
        action: 'delivery_pay.updated',
        entityType: 'delivery_settings',
        entityId: SETTINGS_ID,
        details: { before: { ...before }, after: { ...after } },
      });
      return after;
    });
  }
}

export const tripPay = (meters: number, pay: DeliveryPay): number =>
  byDistance(meters, {
    basePaise: pay.payBasePaise,
    includedMeters: pay.payIncludedMeters,
    perKmPaise: pay.payPerKmPaise,
  });

const toPay = ({ id: _id, updatedAt: _updatedAt, ...pay }: DeliverySettings): DeliveryPay => pay;
