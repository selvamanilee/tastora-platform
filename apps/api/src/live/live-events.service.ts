import { Injectable } from '@nestjs/common';
import type { LiveEventName } from '@tastora/types';
import type { NotificationAudience, Prisma } from '../generated/prisma/client';

export interface Listener {
  userId: string;
  audience: NotificationAudience;
}

/** Announces changes to the browsers of the people concerned. LiveRelay does the sending. */
@Injectable()
export class LiveEventsService {
  /** In the transaction of the change, so that nobody hears of something that did not happen. */
  async add(
    tx: Prisma.TransactionClient,
    name: LiveEventName,
    orderId: string | null,
    listeners: Listener[],
  ): Promise<void> {
    await tx.liveEvent.createMany({
      data: listeners.map(({ userId, audience }) => ({ name, orderId, userId, audience })),
    });
  }
}
