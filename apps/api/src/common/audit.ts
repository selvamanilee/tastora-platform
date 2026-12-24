import type { Prisma } from '../generated/prisma/client';

/** Records an administrative change in the same transaction as the change itself. */
export async function recordAudit(
  tx: Prisma.TransactionClient,
  entry: {
    actorId: string;
    action: string;
    entityType: string;
    entityId: string;
    details?: Prisma.InputJsonObject;
  },
): Promise<void> {
  await tx.auditLog.create({ data: { ...entry, details: entry.details ?? {} } });
}
