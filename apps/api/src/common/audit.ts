import type { Prisma } from '../generated/prisma/client';

/** Settings are one row, whose id is a number. The audit log needs a UUID. */
export const SETTINGS_ID = '00000000-0000-0000-0000-000000000001';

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
