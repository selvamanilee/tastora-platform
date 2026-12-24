import { Injectable } from '@nestjs/common';
import type { Charges } from '@tastora/types';
import { recordAudit } from '../common/audit';
import { PrismaService } from '../database/prisma.service';
import type { ChargeSettings, Prisma } from '../generated/prisma/client';

/** The settings are one row, whose id is a number. The audit log needs a UUID. */
const AUDIT_ID = '00000000-0000-0000-0000-000000000001';
const ONLY_ROW = { id: 1 };

@Injectable()
export class ChargesService {
  constructor(private readonly prisma: PrismaService) {}

  async get(tx: Prisma.TransactionClient = this.prisma): Promise<Charges> {
    return toCharges(await tx.chargeSettings.findUniqueOrThrow({ where: ONLY_ROW }));
  }

  /** Applies to orders placed from now on. Existing orders keep what they were charged. */
  async update(actorId: string, input: Charges): Promise<Charges> {
    return this.prisma.$transaction(async (tx) => {
      const before = await this.get(tx);
      const after = toCharges(await tx.chargeSettings.update({ where: ONLY_ROW, data: input }));
      await recordAudit(tx, {
        actorId,
        action: 'charges.updated',
        entityType: 'charge_settings',
        entityId: AUDIT_ID,
        details: { before: { ...before }, after: { ...after } },
      });
      return after;
    });
  }
}

const toCharges = ({ id: _id, updatedAt: _updatedAt, ...charges }: ChargeSettings): Charges =>
  charges;
