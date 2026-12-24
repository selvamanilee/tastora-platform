import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import type { ReconciliationListQuery } from '@tastora/schemas';
import type { Page, Reconciliation, ReconciliationSummary } from '@tastora/types';
import { ApiException } from '../common/api-exception';
import { recordAudit } from '../common/audit';
import { PrismaService } from '../database/prisma.service';
import type { Prisma } from '../generated/prisma/client';
import { notFound } from '../restaurants/restaurant-access.service';
import { GatewaySyncService } from './gateway-sync.service';
import { PaymentGateway, type Period } from './payment-gateway';

const DAY_MS = 24 * 60 * 60_000;
const INDIA_OFFSET_MS = 5.5 * 60 * 60_000;

/** `2026-12-24` in India. */
export const dayInIndia = (at: Date): string =>
  new Date(at.getTime() + INDIA_OFFSET_MS).toISOString().slice(0, 10);

/** From midnight to the last second, in India. */
export function periodOf(day: string): Period {
  const from = new Date(`${day}T00:00:00+05:30`);
  return { from, to: new Date(from.getTime() + DAY_MS - 1000) };
}

type Issue = Omit<Prisma.ReconciliationIssueCreateManyInput, 'runId'>;
const sum = (amounts: number[]) => BigInt(amounts.reduce((total, amount) => total + amount, 0));

const summaryParts = {
  requestedBy: { select: { name: true } },
  issues: { orderBy: [{ isFixed: 'asc' }, { providerId: 'asc' }] },
} satisfies Prisma.ReconciliationRunInclude;

/** Compares a day's payments and refunds with Razorpay's own list, and catches up on lost news. */
@Injectable()
export class ReconciliationService {
  private readonly logger = new Logger(ReconciliationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly gateway: PaymentGateway,
    private readonly sync: GatewaySyncService,
  ) {}

  /** Returns at once. A busy day takes longer than a browser waits. */
  async start(day: string, actorId: string | null): Promise<Reconciliation> {
    if (day > dayInIndia(new Date())) {
      throw new ApiException(
        HttpStatus.BAD_REQUEST,
        'DAY_AHEAD',
        'Choose today or an earlier day.',
      );
    }
    if (!this.gateway.isEnabled) {
      throw new ApiException(
        HttpStatus.CONFLICT,
        'ONLINE_UNAVAILABLE',
        'Razorpay isn’t set up, so there is nothing to compare with.',
      );
    }
    const date = new Date(day);
    const running = await this.prisma.reconciliationRun.findFirst({
      where: { day: date, status: 'running' },
    });
    if (running) return this.get(running.id);
    const { id } = await this.prisma.$transaction(async (tx) => {
      const run = await tx.reconciliationRun.create({
        data: { day: date, requestedById: actorId },
      });
      if (actorId) {
        await recordAudit(tx, {
          actorId,
          action: 'reconciliation.requested',
          entityType: 'reconciliation_run',
          entityId: run.id,
          details: { day },
        });
      }
      return run;
    });
    void this.run(id, day);
    return this.get(id);
  }

  private async run(id: string, day: string): Promise<void> {
    try {
      const { issues, ...totals } = await this.compare(periodOf(day));
      await this.prisma.reconciliationRun.update({
        where: { id },
        data: { ...totals, status: 'done', issues: { createMany: { data: issues } } },
      });
    } catch (error) {
      this.logger.error(`Reconciliation of ${day} failed: ${error}`);
      await this.prisma.reconciliationRun
        .updateMany({ where: { id }, data: { status: 'failed' } })
        .catch((cause: unknown) => this.logger.error(`Could not say so: ${cause}`));
    }
  }

  private async compare(period: Period) {
    const issues: Issue[] = [];
    // Ours first: whatever is in it must be in theirs, even if more arrives meanwhile.
    const ourPayments = await this.ourPayments(period);
    const ourRefunds = await this.ourRefunds(period);

    const payments = await this.gateway.listPayments(period);
    for (const theirs of payments) {
      const recorded = await this.sync.payment(theirs);
      const isTaken = theirs.status === 'captured';
      const issue = { providerId: theirs.id, theirPaise: theirs.amountPaise };
      if (recorded.kind === 'unknown') {
        if (isTaken) issues.push({ ...issue, kind: 'not_ours', isFixed: false });
      } else if (recorded.amountPaise !== theirs.amountPaise) {
        issues.push({
          ...issue,
          kind: 'amount_differs',
          ourPaise: recorded.amountPaise,
          isFixed: false,
        });
      } else if (recorded.changed && isTaken) {
        issues.push({ ...issue, kind: 'behind', ourPaise: recorded.amountPaise, isFixed: true });
      }
    }

    const refunds = await this.gateway.listRefunds(period);
    for (const theirs of refunds) {
      const recorded = await this.sync.refund(theirs);
      // Its payment is reported on the day it was made.
      if (recorded.kind === 'unknown') continue;
      const issue = {
        providerId: theirs.id,
        ourPaise: recorded.amountPaise,
        theirPaise: theirs.amountPaise,
      };
      if (recorded.amountPaise !== theirs.amountPaise) {
        issues.push({ ...issue, kind: 'amount_differs', isFixed: false });
      } else if (recorded.changed) {
        issues.push({ ...issue, kind: 'behind', isFixed: true });
      }
    }

    const theirIds = new Set([...payments, ...refunds].map(({ id }) => id));
    for (const { providerId, amountPaise } of [...ourPayments, ...ourRefunds]) {
      if (providerId && !theirIds.has(providerId)) {
        issues.push({
          kind: 'missing_there',
          providerId,
          ourPaise: amountPaise,
          isFixed: false,
        });
      }
    }
    const taken = payments.filter(({ status }) => status === 'captured');
    return {
      issues,
      capturedPaise: sum((await this.ourPayments(period)).map((p) => p.amountPaise)),
      theirCapturedPaise: sum(taken.map((p) => p.amountPaise)),
      refundedPaise: sum((await this.ourRefunds(period)).map((r) => r.amountPaise)),
      theirRefundedPaise: sum(
        refunds.filter(({ status }) => status !== 'failed').map((r) => r.amountPaise),
      ),
      feePaise: sum(taken.map((p) => p.feePaise ?? 0)),
    };
  }

  private async ourPayments({ from, to }: Period) {
    const rows = await this.prisma.paymentAttempt.findMany({
      where: { status: 'captured', startedAt: { gte: from, lte: to } },
      select: { providerPaymentId: true, amountPaise: true },
    });
    return rows.map((r) => ({ providerId: r.providerPaymentId, amountPaise: r.amountPaise }));
  }

  private async ourRefunds({ from, to }: Period) {
    const rows = await this.prisma.refund.findMany({
      where: { status: { not: 'failed' }, startedAt: { gte: from, lte: to } },
      select: { providerRefundId: true, amountPaise: true },
    });
    return rows.map((r) => ({ providerId: r.providerRefundId, amountPaise: r.amountPaise }));
  }

  async list({ page, pageSize }: ReconciliationListQuery): Promise<Page<ReconciliationSummary>> {
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.reconciliationRun.findMany({
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        include: summaryParts,
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.reconciliationRun.count(),
    ]);
    return { items: rows.map(toSummary), page, pageSize, total };
  }

  async get(id: string): Promise<Reconciliation> {
    const row = await this.prisma.reconciliationRun.findUnique({
      where: { id },
      include: summaryParts,
    });
    if (!row) throw notFound('Report');
    return {
      ...toSummary(row),
      issues: row.issues.map((issue) => ({
        id: issue.id,
        kind: issue.kind,
        reference: issue.providerId,
        ourPaise: issue.ourPaise,
        theirPaise: issue.theirPaise,
        isFixed: issue.isFixed,
      })),
    };
  }
}

const toSummary = (
  row: Prisma.ReconciliationRunGetPayload<{ include: typeof summaryParts }>,
): ReconciliationSummary => ({
  id: row.id,
  day: row.day.toISOString().slice(0, 10),
  status: row.status,
  createdAt: row.createdAt.toISOString(),
  requestedBy: row.requestedById && (row.requestedBy?.name ?? 'A member of staff'),
  capturedPaise: Number(row.capturedPaise),
  theirCapturedPaise: Number(row.theirCapturedPaise),
  refundedPaise: Number(row.refundedPaise),
  theirRefundedPaise: Number(row.theirRefundedPaise),
  feePaise: Number(row.feePaise),
  fixedCount: row.issues.filter(({ isFixed }) => isFixed).length,
  openCount: row.issues.filter(({ isFixed }) => !isFixed).length,
});
