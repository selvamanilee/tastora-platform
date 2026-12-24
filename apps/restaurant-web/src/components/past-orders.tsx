'use client';

import { useRestaurantOrders } from '@tastora/api-client/react';
import { formatOrderNumber, formatPaise } from '@tastora/schemas';
import type { RestaurantOrder } from '@tastora/types';
import { ButtonLink, helpWithOrder, Pager, QueryView } from '@tastora/ui';
import { useState } from 'react';
import { describeReason, formatDateTime, KitchenStatusTag, OrdersNav } from './order-parts';

const PAGE_SIZE = 20;

export function PastOrders() {
  const [page, setPage] = useState(1);
  const query = useRestaurantOrders({ stage: 'past', page, pageSize: PAGE_SIZE });
  return (
    <>
      <OrdersNav current="past" />
      <QueryView query={query} loadingLabel="Loading past orders">
        {({ items, total }) =>
          items.length === 0 ? (
            <p>No finished orders yet.</p>
          ) : (
            <>
              <ul
                aria-label="Past orders"
                aria-busy={query.isFetching}
                className="max-w-4xl divide-y divide-border border-y border-border"
              >
                {items.map((order) => (
                  <Row key={order.id} order={order} />
                ))}
              </ul>
              <Pager total={total} page={page} pageSize={PAGE_SIZE} noun="order" onPage={setPage} />
            </>
          )
        }
      </QueryView>
    </>
  );
}

function Row({ order }: { order: RestaurantOrder }) {
  const { number, status, customerName, branchName, placedAt, lines, foodPaise, timeline } = order;
  const last = timeline.at(-1);
  const why = last?.reason
    ? describeReason(last.reason)
    : status === 'cancelled' &&
      (last?.actor === 'staff' ? 'Tastora support cancelled it' : 'The customer cancelled');
  return (
    <li className="flex items-start justify-between gap-6 py-4">
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <KitchenStatusTag status={status} />
          <span className="font-bold tabular-nums">{formatOrderNumber(number)}</span>
          {customerName}
        </p>
        <p className="mt-1 break-words">
          {lines.map(({ name, quantity }) => `${quantity} × ${name}`).join(', ')}
        </p>
        {why && <p>{why}</p>}
        <p className="text-muted-foreground">
          {branchName}, {formatDateTime(placedAt)}
        </p>
        <ButtonLink variant="link" href={helpWithOrder(order)} className="min-h-0">
          Get help<span className="sr-only"> with order {formatOrderNumber(number)}</span>
        </ButtonLink>
      </div>
      <p className="text-right font-semibold tabular-nums">
        {formatPaise(foodPaise)}
        <span className="block font-normal text-muted-foreground">food</span>
      </p>
    </li>
  );
}
