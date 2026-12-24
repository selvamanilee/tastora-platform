import {
  type AdminTicket,
  type AdminTicketSummary,
  type Page,
  type Ticket,
  TICKET_AUDIENCES,
  TICKET_STATUSES,
  TICKET_TOPICS,
  type TicketSummary,
} from '@tastora/types';
import { z } from 'zod';
import { nullableText, pageFields, pageOf, searchField, text } from './fields';

// --- Requests ---

const message = text(3000, 'Write a message.');

export const createTicketSchema = z.strictObject({
  topic: z.enum(TICKET_TOPICS, 'Choose what it’s about.'),
  orderId: z.uuid().nullable().default(null),
  subject: text(120, 'Say in a few words what it’s about.'),
  message,
});
export const ticketListQuerySchema = z.strictObject(pageFields);
export const ticketReplySchema = z.strictObject({ message });

export const adminTicketListQuerySchema = z.strictObject({
  status: z.enum(TICKET_STATUSES).optional(),
  topic: z.enum(TICKET_TOPICS).optional(),
  audience: z.enum(TICKET_AUDIENCES).optional(),
  assignee: z.enum(['me', 'nobody']).optional(),
  search: searchField,
  ...pageFields,
});
export const adminTicketReplySchema = z.strictObject({
  message,
  /** For other staff only. */
  isInternal: z.boolean().default(false),
});
export const updateTicketSchema = z
  .strictObject({
    status: z.enum(['open', 'resolved']),
    /** Take it, or leave it for someone else. */
    isMine: z.boolean(),
  })
  .partial()
  .refine((change) => Object.keys(change).length > 0, 'Say what to change.');

export type CreateTicketInput = z.output<typeof createTicketSchema>;
export type TicketListQuery = z.output<typeof ticketListQuerySchema>;
export type TicketReplyInput = z.output<typeof ticketReplySchema>;
export type AdminTicketListQuery = z.output<typeof adminTicketListQuerySchema>;
export type AdminTicketReplyInput = z.output<typeof adminTicketReplySchema>;
export type UpdateTicketInput = z.output<typeof updateTicketSchema>;

// --- Responses ---

const summaryFields = {
  id: z.uuid(),
  topic: z.enum(TICKET_TOPICS),
  subject: z.string(),
  status: z.enum(TICKET_STATUSES),
  orderNumber: z.number().nullable(),
  createdAt: z.string(),
  lastMessageAt: z.string(),
};
const messageFields = {
  id: z.string(),
  body: z.string(),
  isStaff: z.boolean(),
  createdAt: z.string(),
};
export const ticketPageSchema = pageOf(z.object(summaryFields)) satisfies z.ZodType<
  Page<TicketSummary>
>;
export const ticketSchema = z.object({
  ...summaryFields,
  orderId: nullableText,
  messages: z.array(z.object(messageFields)),
}) satisfies z.ZodType<Ticket>;

const adminFields = {
  ...summaryFields,
  audience: z.enum(TICKET_AUDIENCES),
  personName: nullableText,
  assigneeName: nullableText,
};
export const adminTicketPageSchema = pageOf(z.object(adminFields)) satisfies z.ZodType<
  Page<AdminTicketSummary>
>;
export const adminTicketSchema = z.object({
  ...adminFields,
  orderId: nullableText,
  person: z.object({
    id: z.uuid(),
    name: nullableText,
    email: nullableText,
    phone: nullableText,
  }),
  isMine: z.boolean(),
  messages: z.array(
    z.object({ ...messageFields, authorName: nullableText, isInternal: z.boolean() }),
  ),
}) satisfies z.ZodType<AdminTicket>;
