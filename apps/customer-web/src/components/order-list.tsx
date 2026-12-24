'use client';

import { useOrders } from '@tastora/api-client/react';
import { formatOrderNumber, formatPaise } from '@tastora/schemas';
import type { OrderSummary } from '@tastora/types';
import { ButtonLink, NewsList, Pager, QueryView } from '@tastora/ui';
import { useState } from 'react';
import { formatDateTime } from '@/lib/format';
import { ReorderButton } from './order-actions';
import { OrderStatusTag } from './order-progress';

const PAGE_SIZE = 10;

export function OrderList() {
  const [page, setPage] = useState(1);
  const query = useOrders({ page, pageSize: PAGE_SIZE });
  return (
    <>
      <NewsList hrefFor={(id) => `/orders/${id}`} />
      <QueryView query={query} loadingLabel="Loading your orders">
        {({ items, total }) =>
          items.length === 0 ? (
            <>
              <p className="max-w-xl text-lg">
                You haven’t ordered anything yet. Your orders will be kept here.
              </p>
              <ButtonLink href="/" className="mt-5">
                Find restaurants
              </ButtonLink>
            </>
          ) : (
            <>
              <ul
                aria-label="Your orders"
                aria-busy={query.isFetching}
                className="divide-y divide-border border-y border-border"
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

function Row({ order }: { order: OrderSummary }) {
  const { id, number, status, restaurantName, branchName, dishes, totalPaise, createdAt } = order;
  return (
    <li className="flex flex-wrap items-start justify-between gap-x-8 gap-y-4 py-5">
      <div className="min-w-0 flex-1 basis-72">
        <OrderStatusTag status={status} />
        <h2 className="mt-1.5 text-xl font-bold">
          <ButtonLink variant="link" href={`/orders/${id}`} className="min-h-0 justify-start">
            {restaurantName}
          </ButtonLink>
        </h2>
        <p className="break-words">
          {dishes.map(({ name, quantity }) => `${quantity} × ${name}`).join(', ')}
        </p>
        <p className="text-muted-foreground">
          {branchName}, {formatDateTime(createdAt)}, order {formatOrderNumber(number)}
        </p>
      </div>
      <div className="flex items-center gap-6">
        <span className="font-semibold tabular-nums">{formatPaise(totalPaise)}</span>
        {status === 'awaiting_payment' ? (
          <ButtonLink href={`/orders/${id}`}>Pay now</ButtonLink>
        ) : (
          <ReorderButton orderId={id} label={`Order again from ${restaurantName}`} />
        )}
      </div>
    </li>
  );
}
