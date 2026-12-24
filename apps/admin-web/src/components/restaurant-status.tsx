import type { RestaurantStatus } from '@tastora/types';
import { StatusTag, type StatusTone } from '@tastora/ui';

export const STATUS_LABEL: Record<RestaurantStatus, string> = {
  draft: 'Draft',
  in_review: 'Waiting for review',
  approved: 'Approved',
  rejected: 'Sent back',
  suspended: 'Suspended',
};

const TONE: Record<RestaurantStatus, StatusTone> = {
  draft: 'neutral',
  in_review: 'waiting',
  approved: 'good',
  rejected: 'neutral',
  suspended: 'bad',
};

export function RestaurantStatusTag({ status }: { status: RestaurantStatus }) {
  return <StatusTag tone={TONE[status]}>{STATUS_LABEL[status]}</StatusTag>;
}
