'use client';

import { useCommissions } from '@tastora/api-client/admin';
import { formatOrderNumber, formatPaise } from '@tastora/schemas';
import type { CommissionRecord } from '@tastora/types';
import { ButtonLink, useCan } from '@tastora/ui';
import { type Column, DataTable, Detail, FilterDay, Filters, SearchField } from './data-table';
import { formatDate, formatPercent } from './format';
import { useTable } from './use-table';

/** What Tastora and the restaurant earned from each delivered order. */
export function CommissionTable() {
  const table = useTable({ from: '', to: '' });
  const canSeeOrders = useCan()('orders:read');
  const columns: Column<CommissionRecord>[] = [
    {
      heading: 'Order',
      cell: ({ orderId, orderNumber, completedAt }) => (
        <>
          {canSeeOrders ? (
            <ButtonLink variant="link" href={`/orders/${orderId}`} className="min-h-0 tabular-nums">
              {formatOrderNumber(orderNumber)}
            </ButtonLink>
          ) : (
            <strong className="tabular-nums">{formatOrderNumber(orderNumber)}</strong>
          )}
          <Detail>{formatDate(completedAt)}</Detail>
        </>
      ),
    },
    { heading: 'Restaurant', cell: ({ restaurantName }) => restaurantName },
    { heading: 'Food', isNumber: true, cell: ({ foodPaise }) => formatPaise(foodPaise) },
    {
      heading: 'Commission',
      isNumber: true,
      cell: ({ commissionPaise, basisPoints }) => (
        <>
          {formatPaise(commissionPaise)}
          <Detail>{formatPercent(basisPoints)}</Detail>
        </>
      ),
    },
    {
      heading: 'Restaurant earns',
      isNumber: true,
      cell: ({ earningPaise, packagingFeePaise }) => (
        <>
          {formatPaise(earningPaise)}
          {packagingFeePaise > 0 && (
            <Detail>with {formatPaise(packagingFeePaise)} for packaging</Detail>
          )}
        </>
      ),
    },
    {
      heading: 'Settlement',
      cell: ({ isSettled }) => (isSettled ? 'Settled' : 'Not yet'),
    },
  ];
  return (
    <>
      <Filters>
        <FilterDay
          label="From"
          value={table.filters.from}
          onChange={(day) => table.setFilter('from', day)}
        />
        <FilterDay
          label="To"
          value={table.filters.to}
          onChange={(day) => table.setFilter('to', day)}
        />
        <SearchField hint="Order number, customer or restaurant" {...table} />
      </Filters>
      <DataTable
        query={useCommissions(table.query)}
        getKey={({ id }) => id}
        columns={columns}
        noun="order"
        empty={table.isNarrowed ? 'No orders match.' : 'No order has been delivered yet.'}
        page={table.page}
        onPage={table.setPage}
      />
    </>
  );
}
