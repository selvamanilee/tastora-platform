import { Injectable } from '@nestjs/common';
import type { NotificationList } from '@tastora/types';
import { PrismaService } from '../database/prisma.service';
import type { NotificationAudience, Prisma } from '../generated/prisma/client';

type Tx = Prisma.TransactionClient;

const LATEST = 30;

@Injectable()
export class NotificationsService {
  constructor(private readonly prisma: PrismaService) {}

  /** In the transaction of the change it is about, so that neither exists without the other. */
  async add(
    tx: Tx,
    data: { userId: string; audience: NotificationAudience; message: string } & (
      { orderId: string } | { ticketId: string }
    ),
  ): Promise<void> {
    await tx.notification.create({ data });
  }

  /** Marks what was said about an order as read, once it no longer matters. */
  async settle(tx: Tx, orderId: string, audience: NotificationAudience): Promise<void> {
    await tx.notification.updateMany({
      where: { orderId, audience, readAt: null },
      data: { readAt: new Date() },
    });
  }

  /** Marks answers from support as read, once the person has opened them. */
  async settleTicket(ticketId: string): Promise<void> {
    await this.prisma.notification.updateMany({
      where: { ticketId, readAt: null },
      data: { readAt: new Date() },
    });
  }

  async list(userId: string, audience: NotificationAudience): Promise<NotificationList> {
    const [rows, unreadCount] = await this.prisma.$transaction([
      this.prisma.notification.findMany({
        where: { userId, audience },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        take: LATEST,
      }),
      this.prisma.notification.count({ where: { userId, audience, readAt: null } }),
    ]);
    return {
      items: rows.map(({ id, orderId, ticketId, message, createdAt, readAt }) => ({
        id,
        orderId,
        ticketId,
        message,
        createdAt: createdAt.toISOString(),
        isRead: readAt !== null,
      })),
      unreadCount,
    };
  }

  async markRead(
    userId: string,
    audience: NotificationAudience,
    until: string,
  ): Promise<NotificationList> {
    await this.prisma.notification.updateMany({
      where: { userId, audience, readAt: null, createdAt: { lte: new Date(until) } },
      data: { readAt: new Date() },
    });
    return this.list(userId, audience);
  }
}
