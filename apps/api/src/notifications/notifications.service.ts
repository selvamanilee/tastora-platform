import { Inject, Injectable } from '@nestjs/common';
import { channelsIn } from '@tastora/messaging';
import { fillWording } from '@tastora/schemas';
import {
  type Channel,
  NOTIFICATION_KINDS,
  type NotificationKind,
  type NotificationList,
  type NotificationValues,
} from '@tastora/types';
import { ENV, type Env } from '../config/config.module';
import { PrismaService } from '../database/prisma.service';
import type {
  NotificationAudience,
  NotificationTemplate,
  Prisma,
} from '../generated/prisma/client';
import { type Listener, LiveEventsService } from '../live/live-events.service';

type Tx = Prisma.TransactionClient;

const LATEST = 30;
/** The app shows an offer itself for as long as it lasts. As news it would only be clutter. */
const OFFER = 'delivery_offer' satisfies NotificationKind;
const isNews = { OR: [{ kind: null }, { kind: { not: OFFER } }] };

export const channelsOf = (template: NotificationTemplate): Channel[] => [
  ...(template.byPush ? (['push'] as const) : []),
  ...(template.byEmail ? (['email'] as const) : []),
  ...(template.bySms ? (['sms'] as const) : []),
];

@Injectable()
export class NotificationsService {
  private readonly available: Channel[];

  constructor(
    @Inject(ENV) env: Env,
    private readonly prisma: PrismaService,
    private readonly live: LiveEventsService,
  ) {
    this.available = channelsIn(env);
  }

  /**
   * In the transaction of the change it is about, so that neither exists without the other. That
   * includes the messages it sends out: MessageQueueService picks them up once it is over.
   */
  async add<K extends NotificationKind>(
    tx: Tx,
    kind: K,
    values: NotificationValues<K>,
    to: Listener,
    subject: { orderId: string } | { ticketId: string },
  ): Promise<void> {
    const template = await tx.notificationTemplate.findUniqueOrThrow({ where: { kind } });
    const { id } = await tx.notification.create({
      data: {
        ...to,
        ...subject,
        kind,
        title: fillWording(template.title, values),
        message: fillWording(template.message, values),
      },
    });
    if (kind !== OFFER) await this.live.add(tx, 'notification.created', null, [to]);

    const channels = channelsOf(template).filter((channel) => this.available.includes(channel));
    if (channels.length === 0) return;
    const expiresAt = new Date(Date.now() + NOTIFICATION_KINDS[kind].lasts * 1000);
    const addresses = await this.addressesOf(tx, to);
    await tx.outgoingMessage.createMany({
      data: addresses
        .filter(({ channel }) => channels.includes(channel))
        .map((address) => ({ notificationId: id, expiresAt, ...address })),
    });
  }

  /** Where someone can be reached outside the app. */
  private async addressesOf(
    tx: Tx,
    { userId, audience }: Listener,
  ): Promise<{ channel: Channel; deviceId?: string }[]> {
    const user = await tx.user.findUniqueOrThrow({
      where: { id: userId },
      include: {
        pushDevices: {
          // Someone who signed out there should not be shown anything any more.
          where: { session: { app: audience, revokedAt: null, expiresAt: { gt: new Date() } } },
        },
      },
    });
    return [
      ...user.pushDevices.map(({ id }) => ({ channel: 'push' as const, deviceId: id })),
      ...(user.email && user.emailConfirmedAt && user.wantsEmail
        ? [{ channel: 'email' as const }]
        : []),
      ...(user.phone && user.wantsSms ? [{ channel: 'sms' as const }] : []),
    ];
  }

  /**
   * Marks what was said about an order as read, once it no longer matters. Messages about it that
   * were not sent yet stay unsent.
   */
  async settle(tx: Tx, orderId: string, audience: NotificationAudience): Promise<void> {
    await tx.notification.updateMany({
      where: { orderId, audience, readAt: null },
      data: { readAt: new Date() },
    });
  }

  async settleOffer(tx: Tx, orderId: string): Promise<void> {
    await tx.notification.updateMany({
      where: { orderId, kind: OFFER, readAt: null },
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
        where: { userId, audience, ...isNews },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        take: LATEST,
      }),
      this.prisma.notification.count({ where: { userId, audience, readAt: null, ...isNews } }),
    ]);
    return {
      items: rows.map(({ id, orderId, ticketId, title, message, createdAt, readAt }) => ({
        id,
        orderId,
        ticketId,
        title,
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
      where: { userId, audience, readAt: null, createdAt: { lte: new Date(until) }, ...isNews },
      data: { readAt: new Date() },
    });
    return this.list(userId, audience);
  }
}
