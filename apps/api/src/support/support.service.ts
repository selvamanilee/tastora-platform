import { HttpStatus, Injectable } from '@nestjs/common';
import type {
  AdminTicketListQuery,
  AdminTicketReplyInput,
  CreateTicketInput,
  TicketListQuery,
  UpdateTicketInput,
} from '@tastora/schemas';
import type {
  AdminTicket,
  AdminTicketSummary,
  Page,
  Ticket,
  TicketAudience,
  TicketSummary,
} from '@tastora/types';
import { ApiException } from '../common/api-exception';
import { recordAudit } from '../common/audit';
import { asOrderNumber, containing, matchingPerson } from '../common/search';
import { PrismaService } from '../database/prisma.service';
import { taken } from '../delivery/views';
import type { Prisma } from '../generated/prisma/client';
import { NotificationsService } from '../notifications/notifications.service';
import { notFound } from '../restaurants/restaurant-access.service';

type Tx = Prisma.TransactionClient;
/** Someone, in the app they are using. */
export interface Requester {
  userId: string;
  audience: TicketAudience;
}

const MAX_OPEN = 10;

const summaryParts = {
  order: { select: { number: true } },
} satisfies Prisma.SupportTicketInclude;
const adminParts = {
  ...summaryParts,
  user: { select: { id: true, name: true, email: true, phone: true } },
  assignee: { select: { name: true } },
} satisfies Prisma.SupportTicketInclude;
type SummaryRow = Prisma.SupportTicketGetPayload<{ include: typeof summaryParts }>;
type AdminRow = Prisma.SupportTicketGetPayload<{ include: typeof adminParts }>;

@Injectable()
export class SupportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  // --- For the person who asks. Someone else's question reads as not found. ---

  async list(who: Requester, { page, pageSize }: TicketListQuery): Promise<Page<TicketSummary>> {
    const where = { ...who };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.supportTicket.findMany({
        where,
        include: summaryParts,
        orderBy: [{ lastMessageAt: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.supportTicket.count({ where }),
    ]);
    return { items: rows.map(toSummary), page, pageSize, total };
  }

  async create(who: Requester, input: CreateTicketInput): Promise<Ticket> {
    const { topic, orderId, subject, message } = input;
    const open = await this.prisma.supportTicket.count({
      where: { ...who, status: { not: 'resolved' } },
    });
    if (open >= MAX_OPEN) {
      throw new ApiException(
        HttpStatus.CONFLICT,
        'TOO_MANY_QUESTIONS',
        'You have several open questions. Add to one of them instead.',
      );
    }
    if (orderId && !(await this.prisma.order.count({ where: { id: orderId, ...ownOrder(who) } }))) {
      throw notFound('Order');
    }
    const { id } = await this.prisma.supportTicket.create({
      data: {
        ...who,
        topic,
        orderId,
        subject,
        messages: { create: { authorId: who.userId, isStaff: false, body: message } },
      },
    });
    return this.get(who, id);
  }

  async get(who: Requester, id: string): Promise<Ticket> {
    const row = await this.prisma.supportTicket.findFirst({
      where: { id, ...who },
      include: {
        ...summaryParts,
        messages: { where: { isInternal: false }, orderBy: { id: 'asc' } },
      },
    });
    if (!row) throw notFound('Question');
    return {
      ...toSummary(row),
      orderId: row.orderId,
      messages: row.messages.map(toMessage),
    };
  }

  /** Writing again opens a question that was resolved. */
  async reply(who: Requester, id: string, body: string): Promise<Ticket> {
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.supportTicket.updateMany({
        where: { id, ...who },
        data: { status: 'open', lastMessageAt: new Date() },
      });
      if (!count) throw notFound('Question');
      await tx.supportMessage.create({
        data: { ticketId: id, authorId: who.userId, isStaff: false, body },
      });
    });
    return this.get(who, id);
  }

  async markRead(who: Requester, id: string): Promise<void> {
    await this.get(who, id);
    await this.notifications.settleTicket(id);
  }

  // --- For staff ---

  /** Open ones with the longest wait first. Otherwise the latest first. */
  async listForStaff(
    staffId: string,
    query: AdminTicketListQuery,
  ): Promise<Page<AdminTicketSummary>> {
    const { status, topic, audience, assignee, search, page, pageSize } = query;
    const number = asOrderNumber(search);
    const where: Prisma.SupportTicketWhereInput = {
      status,
      topic,
      audience,
      ...(assignee && { assigneeId: assignee === 'me' ? staffId : null }),
      ...(search && {
        OR: [
          ...(number ? [{ order: { number } }] : []),
          { subject: containing(search) },
          { user: matchingPerson(search) },
        ],
      }),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.supportTicket.findMany({
        where,
        include: adminParts,
        orderBy: [{ lastMessageAt: status === 'open' ? 'asc' : 'desc' }, { id: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.supportTicket.count({ where }),
    ]);
    return { items: rows.map(toAdminSummary), page, pageSize, total };
  }

  async getForStaff(staffId: string, id: string): Promise<AdminTicket> {
    const row = await this.prisma.supportTicket.findUnique({
      where: { id },
      include: {
        ...adminParts,
        messages: { orderBy: { id: 'asc' }, include: { author: { select: { name: true } } } },
      },
    });
    if (!row) throw notFound('Question');
    return {
      ...toAdminSummary(row),
      orderId: row.orderId,
      person: row.user,
      isMine: row.assigneeId === staffId,
      messages: row.messages.map((message) => ({
        ...toMessage(message),
        authorName: message.author?.name ?? null,
        isInternal: message.isInternal,
      })),
    };
  }

  /** Whoever answers first takes the question. A note between staff changes nothing else. */
  async answer(staffId: string, id: string, input: AdminTicketReplyInput): Promise<AdminTicket> {
    const { message, isInternal } = input;
    await this.prisma.$transaction(async (tx) => {
      const ticket = await this.hold(tx, id);
      await tx.supportMessage.create({
        data: { ticketId: id, authorId: staffId, isStaff: true, isInternal, body: message },
      });
      if (isInternal) return;
      await tx.supportTicket.update({
        where: { id },
        data: {
          status: 'answered',
          lastMessageAt: new Date(),
          assigneeId: ticket.assigneeId ?? staffId,
        },
      });
      const { userId, audience, subject } = ticket;
      await this.notifications.add(
        tx,
        'support_answer',
        { subject },
        { userId, audience },
        {
          ticketId: id,
        },
      );
    });
    return this.getForStaff(staffId, id);
  }

  async update(staffId: string, id: string, change: UpdateTicketInput): Promise<AdminTicket> {
    const { status, isMine } = change;
    await this.prisma.$transaction(async (tx) => {
      const ticket = await this.hold(tx, id);
      await tx.supportTicket.update({
        where: { id },
        data: { status, ...(isMine !== undefined && { assigneeId: isMine ? staffId : null }) },
      });
      if (!status || status === ticket.status) return;
      await recordAudit(tx, {
        actorId: staffId,
        action: status === 'resolved' ? 'ticket.resolved' : 'ticket.reopened',
        entityType: 'support_ticket',
        entityId: id,
      });
    });
    return this.getForStaff(staffId, id);
  }

  private async hold(tx: Tx, id: string) {
    await tx.$queryRaw`SELECT 1 FROM support_tickets WHERE id = ${id}::uuid FOR UPDATE`;
    const ticket = await tx.supportTicket.findUnique({ where: { id } });
    if (!ticket) throw notFound('Question');
    return ticket;
  }
}

/** The orders that someone can ask about in each app. */
function ownOrder({ userId, audience }: Requester): Prisma.OrderWhereInput {
  switch (audience) {
    case 'customer':
      return { customerId: userId };
    case 'partner':
      return { placedAt: { not: null }, branch: { restaurant: { ownerId: userId } } };
    case 'delivery':
      return { deliveries: { some: { ...taken.where, partner: { userId } } } };
  }
}

const toSummary = (row: SummaryRow): TicketSummary => ({
  id: row.id,
  topic: row.topic,
  subject: row.subject,
  status: row.status,
  orderNumber: row.order?.number ?? null,
  createdAt: row.createdAt.toISOString(),
  lastMessageAt: row.lastMessageAt.toISOString(),
});

const toAdminSummary = (row: AdminRow): AdminTicketSummary => ({
  ...toSummary(row),
  audience: row.audience,
  personName: row.user.name,
  assigneeName: row.assignee && (row.assignee.name ?? 'A member of staff'),
});

const toMessage = (row: { id: bigint; body: string; isStaff: boolean; createdAt: Date }) => ({
  id: String(row.id),
  body: row.body,
  isStaff: row.isStaff,
  createdAt: row.createdAt.toISOString(),
});
