export const TICKET_TOPICS = ['order', 'payment', 'delivery', 'account', 'other'] as const;
export type TicketTopic = (typeof TICKET_TOPICS)[number];

/** `open` waits for staff. `answered` waits for the person who asked. */
export const TICKET_STATUSES = ['open', 'answered', 'resolved'] as const;
export type TicketStatus = (typeof TICKET_STATUSES)[number];

/** Where the person was when they asked. */
export const TICKET_AUDIENCES = ['customer', 'partner', 'delivery'] as const;
export type TicketAudience = (typeof TICKET_AUDIENCES)[number];

export interface TicketSummary {
  id: string;
  topic: TicketTopic;
  subject: string;
  status: TicketStatus;
  orderNumber: number | null;
  createdAt: string;
  lastMessageAt: string;
}

export interface TicketMessage {
  id: string;
  body: string;
  isStaff: boolean;
  createdAt: string;
}

export interface Ticket extends TicketSummary {
  orderId: string | null;
  /** The oldest first. */
  messages: TicketMessage[];
}

export interface AdminTicketSummary extends TicketSummary {
  audience: TicketAudience;
  personName: string | null;
  assigneeName: string | null;
}

export interface AdminTicket extends AdminTicketSummary {
  orderId: string | null;
  person: { id: string; name: string | null; email: string | null; phone: string | null };
  /** Whether it is yours. */
  isMine: boolean;
  /** With notes that only staff see. */
  messages: (TicketMessage & { authorName: string | null; isInternal: boolean })[];
}
