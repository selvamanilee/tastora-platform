import { Injectable } from '@nestjs/common';
import type { DeliveryAssignment, Prisma } from '../generated/prisma/client';
import { type Listener, LiveEventsService } from '../live/live-events.service';
import { NotificationsService } from '../notifications/notifications.service';

type Tx = Prisma.TransactionClient;

const people = {
  partner: { select: { userId: true } },
  order: {
    select: {
      customerId: true,
      branch: { select: { restaurant: { select: { ownerId: true } } } },
    },
  },
} satisfies Prisma.DeliveryAssignmentInclude;
type WithPeople = DeliveryAssignment &
  Prisma.DeliveryAssignmentGetPayload<{ include: typeof people }>;

const partnerOf = ({ partner }: WithPeople): Listener => ({
  userId: partner.userId,
  audience: 'delivery',
});
const everyoneIn = (row: WithPeople): Listener[] => [
  partnerOf(row),
  { userId: row.order.customerId, audience: 'customer' },
  { userId: row.order.branch.restaurant.ownerId, audience: 'partner' },
];

/** Who collects an order. Tells the people concerned whenever that changes. */
@Injectable()
export class AssignmentsService {
  constructor(
    private readonly notifications: NotificationsService,
    private readonly live: LiveEventsService,
  ) {}

  async announceOffer(tx: Tx, id: string): Promise<void> {
    const row = await this.read(tx, id);
    await this.live.add(tx, 'delivery.offered', row.orderId, [partnerOf(row)]);
  }

  async announceAcceptance(tx: Tx, id: string): Promise<void> {
    const row = await this.read(tx, id);
    await this.notifications.settleOffer(tx, row.orderId);
    await this.live.add(tx, 'delivery.assigned', row.orderId, everyoneIn(row));
  }

  /**
   * Ends offers, and jobs that were not collected yet. Resolves to those that it ended, which are
   * fewer than match when someone else was faster.
   */
  async end(
    tx: Tx,
    where: Prisma.DeliveryAssignmentWhereInput & {
      status: 'offered' | 'accepted' | { in: ('offered' | 'accepted')[] };
    },
    status: 'declined' | 'expired' | 'released' | 'cancelled',
  ): Promise<{ id: string; orderId: string; partnerUserId: string; wasAccepted: boolean }[]> {
    const ended = await tx.deliveryAssignment.updateManyAndReturn({
      where,
      data: { status, endedAt: new Date() },
      select: { id: true },
    });
    const rows = await Promise.all(ended.map(({ id }) => this.read(tx, id)));
    for (const row of rows) {
      if (row.acceptedAt) {
        await this.live.add(tx, 'delivery.released', row.orderId, everyoneIn(row));
      } else {
        await this.notifications.settleOffer(tx, row.orderId);
        await this.live.add(tx, 'delivery.released', row.orderId, [partnerOf(row)]);
      }
    }
    return rows.map(({ id, orderId, partner, acceptedAt }) => ({
      id,
      orderId,
      partnerUserId: partner.userId,
      wasAccepted: acceptedAt !== null,
    }));
  }

  private read(tx: Tx, id: string): Promise<WithPeople> {
    return tx.deliveryAssignment.findUniqueOrThrow({ where: { id }, include: people });
  }
}
