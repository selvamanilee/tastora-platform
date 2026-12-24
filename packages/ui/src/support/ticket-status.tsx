import type { TicketStatus, TicketTopic } from '@tastora/types';
import { StatusTag, type StatusTone } from '../components/status-tag';

export const TOPIC_LABEL: Record<TicketTopic, string> = {
  order: 'An order',
  payment: 'A payment or refund',
  delivery: 'A delivery',
  account: 'Your account',
  other: 'Something else',
};

const STATUS: Record<TicketStatus, [StatusTone, string]> = {
  open: ['waiting', 'Waiting for an answer'],
  answered: ['good', 'Answered'],
  resolved: ['neutral', 'Resolved'],
};
export function TicketStatusTag({ status }: { status: TicketStatus }) {
  const [tone, label] = STATUS[status];
  return <StatusTag tone={tone}>{label}</StatusTag>;
}
