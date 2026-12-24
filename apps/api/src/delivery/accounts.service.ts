import { HttpStatus, Injectable } from '@nestjs/common';
import { formatPaise, type PartnerBalanceListQuery, type TransferInput } from '@tastora/schemas';
import type { Page, PartnerAccount, PartnerBalance } from '@tastora/types';
import { ApiException } from '../common/api-exception';
import { recordAudit } from '../common/audit';
import { PrismaService } from '../database/prisma.service';
import { Prisma } from '../generated/prisma/client';
import { lockPartner } from './partner-access';

type Tx = Prisma.TransactionClient;

const LATEST = 20;
const conflict = (code: string, message: string) =>
  new ApiException(HttpStatus.CONFLICT, code, message);

/** One row for each partner: what they earned and collected, and what changed hands since. */
export const partnerBalances = Prisma.sql`
  SELECT p.id AS "partnerId", u.name, u.phone, u.email, job.earned AS "earnedPaise",
    job.collected AS "collectedPaise", moved.cash_in AS "cashInPaise",
    job.earned - job.collected - moved.paid_out + moved.cash_in AS "balancePaise"
  FROM delivery_partners p
  JOIN users u ON u.id = p.user_id
  CROSS JOIN LATERAL (
    SELECT coalesce(sum(earned_paise), 0)::float8 AS earned,
      coalesce(sum(collected_paise), 0)::float8 AS collected
    FROM delivery_assignments WHERE partner_id = p.id
  ) AS job
  CROSS JOIN LATERAL (
    SELECT coalesce(sum(amount_paise) FILTER (WHERE kind = 'paid_out'), 0)::float8 AS paid_out,
      coalesce(sum(amount_paise) FILTER (WHERE kind = 'cash_in'), 0)::float8 AS cash_in
    FROM partner_transfers WHERE partner_id = p.id
  ) AS moved`;
type BalanceRow = PartnerBalance & { cashInPaise: number };

/** What Tastora and its delivery partners owe each other. */
@Injectable()
export class PartnerAccountsService {
  constructor(private readonly prisma: PrismaService) {}

  async get(partnerId: string, tx: Tx = this.prisma): Promise<PartnerAccount> {
    const { balancePaise } = await this.balance(tx, partnerId);
    const transfers = await tx.partnerTransfer.findMany({
      where: { partnerId },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      take: LATEST,
    });
    return {
      balancePaise,
      transfers: transfers.map(({ id, kind, amountPaise, reference, createdAt }) => ({
        id,
        kind,
        amountPaise,
        reference,
        createdAt: createdAt.toISOString(),
      })),
    };
  }

  /** The largest amounts first, whichever way they go. */
  async list(query: PartnerBalanceListQuery): Promise<Page<PartnerBalance>> {
    const { show, search, page, pageSize } = query;
    const wanted = Prisma.sql`
      WHERE (${show} = 'all' OR (${show} = 'owed' AND "balancePaise" > 0)
          OR (${show} = 'holding' AND "balancePaise" < 0))
        AND (${search} = '' OR strpos(lower(concat_ws(' ', name, phone, email)), lower(${search})) > 0)`;
    const [items, [count]] = await this.prisma.$transaction([
      this.prisma.$queryRaw<PartnerBalance[]>`
        WITH balance AS (${partnerBalances})
        SELECT "partnerId", name, phone, "earnedPaise", "collectedPaise", "balancePaise"
        FROM balance ${wanted}
        ORDER BY abs("balancePaise") DESC, "partnerId"
        LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`,
      this.prisma.$queryRaw<{ total: number }[]>`
        WITH balance AS (${partnerBalances})
        SELECT count(*)::int AS total FROM balance ${wanted}`,
    ]);
    return { items, page, pageSize, total: count!.total };
  }

  /** Records money that changed hands outside Tastora. Sending the same id again changes nothing. */
  async record(actorId: string, partnerId: string, input: TransferInput): Promise<PartnerAccount> {
    const { id, kind, amountPaise, reference } = input;
    return this.prisma.$transaction(async (tx) => {
      await lockPartner(tx, partnerId);
      const existing = await tx.partnerTransfer.findUnique({ where: { id } });
      if (existing) {
        const isSame =
          existing.partnerId === partnerId &&
          existing.kind === kind &&
          existing.amountPaise === amountPaise;
        if (!isSame) {
          throw conflict('TRANSFER_EXISTS', 'This was already recorded with other details.');
        }
        return this.get(partnerId, tx);
      }
      const { balancePaise, collectedPaise, cashInPaise } = await this.balance(tx, partnerId);
      const most = Math.max(0, kind === 'paid_out' ? balancePaise : collectedPaise - cashInPaise);
      if (amountPaise > most) {
        throw conflict(
          'TRANSFER_TOO_LARGE',
          kind === 'paid_out'
            ? `Tastora owes this partner ${formatPaise(most)}.`
            : `This partner has ${formatPaise(most)} of customers’ cash left to hand over.`,
        );
      }
      await tx.partnerTransfer.create({
        data: { id, partnerId, kind, amountPaise, reference, createdById: actorId },
      });
      await recordAudit(tx, {
        actorId,
        action: `delivery_partner.${kind}`,
        entityType: 'delivery_partner',
        entityId: partnerId,
        details: { transferId: id, amountPaise, reference },
      });
      return this.get(partnerId, tx);
    });
  }

  private async balance(tx: Tx, partnerId: string): Promise<BalanceRow> {
    const [row] = await tx.$queryRaw<BalanceRow[]>`
      ${partnerBalances} WHERE p.id = ${partnerId}::uuid`;
    return row!;
  }
}
