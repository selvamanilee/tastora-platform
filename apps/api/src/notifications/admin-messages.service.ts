import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { channelsIn } from '@tastora/messaging';
import {
  type MessageListQuery,
  type NotificationTemplateInput,
  unknownField,
} from '@tastora/schemas';
import {
  CHANNELS,
  type MessagingHealth,
  NOTIFICATION_KIND_NAMES,
  NOTIFICATION_KINDS,
  type NotificationKind,
  type NotificationTemplate,
  type OutgoingMessage,
  type Page,
} from '@tastora/types';
import { ApiException } from '../common/api-exception';
import { recordAudit, SETTINGS_ID } from '../common/audit';
import { matchingPerson } from '../common/search';
import { ENV, type Env } from '../config/config.module';
import { PrismaService } from '../database/prisma.service';
import type { NotificationTemplate as TemplateRow, Prisma } from '../generated/prisma/client';
import { notFound } from '../restaurants/restaurant-access.service';
import { channelsOf } from './notifications.service';

const DAY_MS = 24 * 60 * 60_000;
const parts = {
  notification: { include: { user: { select: { id: true, name: true } } } },
} satisfies Prisma.OutgoingMessageInclude;
type Row = Prisma.OutgoingMessageGetPayload<{ include: typeof parts }>;

/** What went out of Tastora, what did not, and in which words. */
@Injectable()
export class AdminMessagesService {
  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly prisma: PrismaService,
  ) {}

  /** The latest first. */
  async list(query: MessageListQuery): Promise<Page<OutgoingMessage>> {
    const { status, channel, search, page, pageSize } = query;
    const where: Prisma.OutgoingMessageWhereInput = {
      status,
      channel,
      ...(search && { notification: { user: matchingPerson(search) } }),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.outgoingMessage.findMany({
        where,
        include: parts,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.outgoingMessage.count({ where }),
    ]);
    return { items: rows.map(toMessage), page, pageSize, total };
  }

  async health(): Promise<MessagingHealth> {
    const open = {
      status: { in: ['pending', 'sending'] },
    } satisfies Prisma.OutgoingMessageWhereInput;
    const [groups, oldest] = await Promise.all([
      this.prisma.outgoingMessage.groupBy({
        by: ['channel', 'status'],
        where: { OR: [{ createdAt: { gte: new Date(Date.now() - DAY_MS) } }, open] },
        _count: true,
      }),
      this.prisma.outgoingMessage.findFirst({ where: open, orderBy: { createdAt: 'asc' } }),
    ]);
    const available = channelsIn(this.env);
    return {
      channels: CHANNELS.map((channel) => {
        const count = (...statuses: Row['status'][]) =>
          groups
            .filter((group) => group.channel === channel && statuses.includes(group.status))
            .reduce((sum, { _count }) => sum + _count, 0);
        return {
          channel,
          isAvailable: available.includes(channel),
          sent: count('sent'),
          failed: count('failed'),
          skipped: count('skipped'),
          waiting: count('pending', 'sending'),
        };
      }),
      waitingSeconds:
        oldest && Math.max(0, Math.round((Date.now() - oldest.createdAt.getTime()) / 1000)),
    };
  }

  /** Someone at Tastora decides that it is still worth sending, however old it is. */
  async retry(actorId: string, id: string): Promise<OutgoingMessage> {
    return this.prisma.$transaction(async (tx) => {
      const before = await tx.outgoingMessage.findUnique({ where: { id }, include: parts });
      if (!before) throw notFound('Message');
      const kind = before.notification.kind as NotificationKind | null;
      const lasts = kind ? NOTIFICATION_KINDS[kind].lasts : 0;
      const { count } = await tx.outgoingMessage.updateMany({
        where: { id, status: 'failed' },
        data: {
          status: 'pending',
          problem: null,
          finishedAt: null,
          queuedAt: null,
          expiresAt: new Date(Date.now() + Math.max(lasts, 60 * 60) * 1000),
        },
      });
      if (!count) {
        throw new ApiException(
          HttpStatus.CONFLICT,
          'NOT_FAILED',
          'Only a message that failed can be sent again. Reload to see what became of this one.',
        );
      }
      await recordAudit(tx, {
        actorId,
        action: 'message.retried',
        entityType: 'message',
        entityId: id,
        details: { channel: before.channel, problem: before.problem },
      });
      return toMessage(
        await tx.outgoingMessage.findUniqueOrThrow({ where: { id }, include: parts }),
      );
    });
  }

  async templates(): Promise<NotificationTemplate[]> {
    const rows = await this.prisma.notificationTemplate.findMany();
    return NOTIFICATION_KIND_NAMES.flatMap((kind) =>
      rows.filter((row) => row.kind === kind).map(toTemplate),
    );
  }

  async changeTemplate(
    actorId: string,
    kind: NotificationKind,
    { title, message, channels }: NotificationTemplateInput,
  ): Promise<NotificationTemplate> {
    for (const [field, wording] of Object.entries({ title, message })) {
      const unknown = unknownField(kind, wording);
      if (unknown === undefined) continue;
      const known = NOTIFICATION_KINDS[kind].fields.map((name) => `{${name}}`).join(' and ');
      throw new ApiException(
        HttpStatus.BAD_REQUEST,
        'UNKNOWN_FIELD',
        `The ${field} can use only ${known} in braces.`,
      );
    }
    return this.prisma.$transaction(async (tx) => {
      const before = await tx.notificationTemplate.findUniqueOrThrow({ where: { kind } });
      const row = await tx.notificationTemplate.update({
        where: { kind },
        data: {
          title,
          message,
          byPush: channels.includes('push'),
          byEmail: channels.includes('email'),
          bySms: channels.includes('sms'),
        },
      });
      await recordAudit(tx, {
        actorId,
        action: 'message.wording_changed',
        entityType: 'message',
        entityId: SETTINGS_ID,
        details: { kind, before: { ...toTemplate(before) }, after: { ...toTemplate(row) } },
      });
      return toTemplate(row);
    });
  }
}

const toMessage = ({ notification, ...row }: Row): OutgoingMessage => ({
  id: row.id,
  kind: notification.kind as NotificationKind | null,
  channel: row.channel,
  status: row.status,
  message: notification.message,
  person: notification.user,
  attempts: row.attempts,
  problem: row.problem,
  createdAt: row.createdAt.toISOString(),
  finishedAt: row.finishedAt?.toISOString() ?? null,
});

const toTemplate = (row: TemplateRow): NotificationTemplate => ({
  kind: row.kind as NotificationKind,
  title: row.title,
  message: row.message,
  channels: channelsOf(row),
});
