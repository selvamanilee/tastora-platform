import { formatPaise } from '@tastora/schemas';
import { formatPercent } from './format';

/** What someone did, after their name. */
const ACTIONS: Record<string, string> = {
  'branch.paused': 'paused a branch',
  'branch.resumed': 'resumed a branch',
  'charges.updated': 'changed the charges',
  'commission.updated': 'changed the usual commission',
  'coupon.created': 'created a coupon',
  'coupon.switched_on': 'switched a coupon on',
  'coupon.switched_off': 'switched a coupon off',
  'cuisine.created': 'added a cuisine',
  'cuisine.updated': 'changed a cuisine',
  'delivery_partner.registered': 'applied to deliver',
  'delivery_partner.submitted': 'sent an application to deliver',
  'delivery_partner.approved': 'approved a delivery partner',
  'delivery_partner.rejected': 'sent back a delivery partner',
  'delivery_partner.suspended': 'suspended a delivery partner',
  'delivery_partner.reinstated': 'reinstated a delivery partner',
  'delivery_partner.document_opened': 'opened a delivery partner’s document',
  'delivery_partner.document_verified': 'verified a delivery partner’s document',
  'delivery_partner.document_rejected': 'rejected a delivery partner’s document',
  'delivery_partner.paid_out': 'recorded a payment to a delivery partner',
  'delivery_partner.cash_in': 'recorded cash from a delivery partner',
  'delivery_pay.updated': 'changed the pay for delivery partners',
  'message.retried': 'sent a message again',
  'message.wording_changed': 'changed the wording of a message',
  'order.stopped': 'cancelled an order',
  'order.partner_released': 'took an order from a delivery partner',
  'order.finished': 'finished an order',
  'payment_settings.updated': 'changed who can pay in cash',
  'reconciliation.requested': 'checked payments with Razorpay',
  'refund.requested': 'sent a refund',
  'report.downloaded': 'downloaded a report',
  'restaurant.adjusted': 'adjusted what a restaurant earns',
  'restaurant.commission_changed': 'changed a restaurant’s commission',
  'restaurant.registered': 'registered a restaurant',
  'restaurant.submitted': 'sent a restaurant for approval',
  'restaurant.approved': 'approved a restaurant',
  'restaurant.rejected': 'sent back a restaurant',
  'restaurant.suspended': 'suspended a restaurant',
  'restaurant.reinstated': 'reinstated a restaurant',
  'restaurant.document_opened': 'opened a restaurant’s document',
  'restaurant.document_verified': 'verified a restaurant’s document',
  'restaurant.document_rejected': 'rejected a restaurant’s document',
  'review.hidden': 'hid a review',
  'review.shown': 'showed a review again',
  'role.permissions_changed': 'changed what a role can do',
  'settlement.created': 'created a settlement',
  'settlement.paid': 'marked a settlement as paid',
  'settlement.cancelled': 'cancelled a settlement',
  'ticket.resolved': 'resolved a question',
  'ticket.reopened': 'opened a question again',
  'user.admin_granted_by_operator': 'made someone an administrator',
  'user.roles_changed': 'changed someone’s roles',
  'user.suspended': 'suspended a user',
  'user.reinstated': 'reinstated a user',
};
export const describeAction = (action: string): string =>
  ACTIONS[action] ?? action.replace(/[._]/g, ' ');

export const ENTITY_LABEL: Record<string, string> = {
  order: 'Orders',
  restaurant: 'Restaurants',
  branch: 'Branches',
  delivery_partner: 'Delivery partners',
  user: 'Users',
  role: 'Permissions',
  refund: 'Refunds',
  reconciliation_run: 'Reconciliation',
  settlement: 'Settlements',
  coupon: 'Coupons',
  charge_settings: 'Charges',
  commission_settings: 'Commission',
  delivery_settings: 'Pay for delivery partners',
  payment_settings: 'Cash on delivery',
  cuisine: 'Cuisines',
  review: 'Reviews',
  support_ticket: 'Support',
  message: 'Messages',
  report: 'Reports',
};

/** Where someone can look at what was changed. */
const PAGES: Record<string, string> = {
  order: '/orders',
  restaurant: '/restaurants',
  delivery_partner: '/delivery-partners',
  user: '/users',
  settlement: '/settlements',
  support_ticket: '/support',
  reconciliation_run: '/payments/reconciliation',
};
export const pageOf = (entityType: string, id: string): string | undefined =>
  PAGES[entityType] && `${PAGES[entityType]}/${id}`;

/** `deliveryBasePaise` → “delivery base”. */
const toWords = (key: string) =>
  key
    .replace(/(Paise|BasisPoints)$/, '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase() || key;

function toText(key: string, value: unknown): string {
  if (value === null || value === '') return 'none';
  if (typeof value === 'number' && /paise$/i.test(key)) return formatPaise(value);
  if (typeof value === 'number' && /basisPoints$/i.test(key)) return formatPercent(value);
  if (typeof value === 'boolean') return value ? 'yes' : 'no';
  if (Array.isArray(value)) return value.length ? value.map(String).join(', ') : 'none';
  return typeof value === 'object' ? JSON.stringify(value) : String(value);
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** The recorded details in lines. A change shows only what became different. */
export function describeDetails(details: Record<string, unknown>): string[] {
  const { before, after, ...rest } = details;
  // Names of records mean nothing to a reader. The link leads to what matters.
  const others = Object.entries(rest).filter(([key]) => !/Id$/.test(key));
  const changes =
    isObject(before) && isObject(after)
      ? Object.keys(after)
          .filter((key) => JSON.stringify(before[key]) !== JSON.stringify(after[key]))
          .map(
            (key) => `${toWords(key)}: ${toText(key, before[key])}, now ${toText(key, after[key])}`,
          )
      : 'before' in details || 'after' in details
        ? [`${toText('', before)}, now ${toText('', after)}`]
        : [];
  return [...changes, ...others.map(([key, v]) => `${toWords(key)}: ${toText(key, v)}`)];
}
