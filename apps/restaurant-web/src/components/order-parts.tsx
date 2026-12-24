import type {
  OrderLine,
  OrderStatus,
  OrderStopReason,
  RestaurantOrder,
  RestaurantReason,
} from '@tastora/types';
import { ButtonLink, FoodMark, StatusTag, type StatusTone } from '@tastora/ui';

const time = new Intl.DateTimeFormat('en-IN', { timeStyle: 'short', timeZone: 'Asia/Kolkata' });
export const formatTime = (iso: string): string => time.format(new Date(iso));
const dateTime = new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Asia/Kolkata',
});
export const formatDateTime = (iso: string): string => dateTime.format(new Date(iso));

export const REASON_LABEL: Record<RestaurantReason, string> = {
  sold_out: 'Something is sold out',
  too_busy: 'The kitchen is too busy',
  closing: 'We’re closing',
  other: 'Another reason',
};
const STOP_LABEL: Record<OrderStopReason, string> = {
  ...REASON_LABEL,
  no_answer: 'Nobody answered in time',
  unreachable: 'The customer couldn’t be reached',
  wrong_address: 'The address was wrong',
  refused: 'The customer didn’t want it',
};
export const describeReason = (reason: OrderStopReason) => STOP_LABEL[reason];

const STATUS: Record<OrderStatus, [StatusTone, string]> = {
  awaiting_payment: ['neutral', 'Not paid'],
  payment_failed: ['neutral', 'Not paid'],
  placed: ['waiting', 'New'],
  accepted: ['waiting', 'Accepted'],
  preparing: ['waiting', 'Cooking'],
  ready: ['good', 'Ready'],
  picked_up: ['good', 'On its way'],
  delivered: ['good', 'Delivered'],
  undelivered: ['bad', 'Not delivered'],
  rejected: ['bad', 'Turned down'],
  cancelled: ['neutral', 'Cancelled'],
};
export function KitchenStatusTag({ status }: { status: OrderStatus }) {
  const [tone, label] = STATUS[status];
  return <StatusTag tone={tone}>{label}</StatusTag>;
}

/** Who comes for an order, so that nobody else walks off with it. */
export function describeRider({ rider }: RestaurantOrder): string {
  if (!rider) return 'We’re finding someone to collect this.';
  return `${rider.name ?? 'A delivery partner'} is coming to collect this${
    rider.vehicleNumber ? `, on ${rider.vehicleNumber}` : ', by bicycle'
  }.`;
}

/** What to cook, big enough to read across a counter. */
export function DishLines({ lines }: { lines: OrderLine[] }) {
  return (
    <ul className="space-y-2">
      {lines.map((line, index) => (
        <li key={index} className="flex items-start gap-2.5 text-lg leading-snug">
          <span className="mt-1">
            <FoodMark type={line.foodType} />
          </span>
          <span className="min-w-0 break-words">
            <span className="font-bold">
              {line.quantity} × {line.name}
            </span>
            {[line.variantName, ...line.addonNames].filter(Boolean).map((option, i) => (
              <span key={i} className="block text-base">
                {option}
              </span>
            ))}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** The heading of each orders page, and the way to the other. */
export function OrdersNav({ current }: { current: 'queue' | 'past' }) {
  const heading = 'display-type text-4xl';
  return (
    <nav aria-label="Orders" className="mb-8 flex flex-wrap items-baseline gap-x-8 gap-y-1">
      {current === 'queue' ? (
        <h1 className={heading}>Orders</h1>
      ) : (
        <ButtonLink variant="link" href="/orders">
          Orders
        </ButtonLink>
      )}
      {current === 'past' ? (
        <h1 className={heading}>Past orders</h1>
      ) : (
        <ButtonLink variant="link" href="/orders/past">
          Past orders
        </ButtonLink>
      )}
    </nav>
  );
}
