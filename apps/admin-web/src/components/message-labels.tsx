import type { Channel, MessageStatus, NotificationKind } from '@tastora/types';
import { StatusTag, type StatusTone } from '@tastora/ui';

export const CHANNEL_LABEL: Record<Channel, string> = {
  push: 'Notification',
  email: 'Email',
  sms: 'Text message',
};
export const MESSAGE_STATUS_LABEL: Record<MessageStatus, string> = {
  pending: 'Waiting',
  sending: 'Sending',
  sent: 'Sent',
  failed: 'Failed',
  skipped: 'Not needed',
};
const TONE: Record<MessageStatus, StatusTone> = {
  pending: 'waiting',
  sending: 'waiting',
  sent: 'good',
  failed: 'bad',
  skipped: 'neutral',
};
export const MessageTag = ({ status }: { status: MessageStatus }) => (
  <StatusTag tone={TONE[status]}>{MESSAGE_STATUS_LABEL[status]}</StatusTag>
);

/** When each message goes out. */
export const KIND_LABEL: Record<NotificationKind, string> = {
  order_accepted: 'The restaurant accepts the order',
  order_on_its_way: 'The food is collected',
  order_delivered: 'The food arrives',
  order_undelivered: 'The food couldn’t be delivered',
  order_unpaid: 'The order ends because nobody paid',
  order_unanswered: 'The restaurant doesn’t answer in time',
  order_turned_down: 'The restaurant turns the order down',
  order_cancelled: 'The restaurant cancels the order',
  order_cancelled_by_staff: 'Tastora cancels the order',
  kitchen_new_order: 'A new order comes in',
  kitchen_cancelled: 'The customer cancels',
  kitchen_cancelled_by_staff: 'Tastora cancels the order',
  kitchen_missed: 'The restaurant didn’t answer in time',
  kitchen_undelivered: 'The food couldn’t be delivered',
  delivery_offer: 'An order is offered to them',
  delivery_cancelled: 'Their order is cancelled',
  delivery_reassigned: 'Tastora takes the order from them',
  delivery_offline: 'They missed orders and are taken offline',
  support_answer: 'Support answers a question',
};
