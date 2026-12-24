import type { DeliveryPartner, Prisma } from '../generated/prisma/client';
import { notFound } from '../restaurants/restaurant-access.service';

type Tx = Prisma.TransactionClient;

/** Partner endpoints never take a partner id. They start here, from the person signed in. */
export async function partnerOf(tx: Tx, userId: string): Promise<DeliveryPartner> {
  const partner = await tx.deliveryPartner.findUnique({ where: { userId } });
  if (!partner) throw notFound('Delivery profile');
  return partner;
}

/**
 * Reads a partner and holds the row, so that decisions about them happen one at a time. Whoever
 * needs both the order and the partner takes the order first, and an assignment last.
 */
export async function lockPartner(tx: Tx, id: string): Promise<DeliveryPartner> {
  await tx.$queryRaw`SELECT 1 FROM delivery_partners WHERE id = ${id}::uuid FOR UPDATE`;
  const partner = await tx.deliveryPartner.findUnique({ where: { id } });
  if (!partner) throw notFound('Delivery partner');
  return partner;
}
