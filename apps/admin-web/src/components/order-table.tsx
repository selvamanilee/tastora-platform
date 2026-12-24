'use client';

import { useAdminOrders } from '@tastora/api-client/admin';
import { formatOrderNumber, formatPaise } from '@tastora/schemas';
import {
  type AdminOrderSummary,
  ORDER_VIEWS,
  type OrderStatus,
  type OrderView,
} from '@tastora/types';
import { ButtonLink } from '@tastora/ui';
import { useSearchParams } from 'next/navigation';
import {
  type Column,
  DataTable,
  Detail,
  FilterDay,
  Filters,
  FilterSelect,
  SearchField,
} from './data-table';
import { formatDate } from './format';
import { ORDER_LABEL, OrderTag, VIEW_LABEL } from './order-labels';
import { PROVIDER_LABEL } from './payment-labels';
import { pick, useTable } from './use-table';

export const ORDER_COLUMNS: Column<AdminOrderSummary>[] = [
  {
    heading: 'Order',
    cell: ({ id, number, createdAt }) => (
      <>
        <ButtonLink variant="link" href={`/orders/${id}`} className="min-h-0 tabular-nums">
          {formatOrderNumber(number)}
        </ButtonLink>
        <Detail>{formatDate(createdAt)}</Detail>
      </>
    ),
  },
  { heading: 'Status', cell: ({ status }) => <OrderTag status={status} /> },
  {
    heading: 'Restaurant',
    cell: ({ restaurantName, branchName }) => (
      <>
        {restaurantName}
        <Detail>{branchName}</Detail>
      </>
    ),
  },
  { heading: 'Customer', cell: ({ customerName }) => customerName ?? 'No name' },
  { heading: 'Delivery partner', cell: ({ partnerName }) => partnerName ?? 'Nobody' },
  {
    heading: 'Total',
    isNumber: true,
    cell: ({ totalPaise, provider }) => (
      <>
        {formatPaise(totalPaise)}
        {provider && <Detail>{PROVIDER_LABEL[provider]}</Detail>}
      </>
    ),
  },
];

/** Opens on what the address asks for, such as `?view=late`. */
export function OrderTable() {
  const view = pick(ORDER_VIEWS, useSearchParams().get('view')) ?? 'all';
  return <Table key={view} view={view} />;
}

function Table({ view }: { view: OrderView }) {
  const table = useTable({
    view: view as OrderView,
    status: '' as OrderStatus | '',
    from: '',
    to: '',
  });
  const { filters, setFilter } = table;
  const query = useAdminOrders({ ...table.query, view: filters.view });
  return (
    <>
      <Filters>
        <FilterSelect
          label="Show"
          all={VIEW_LABEL.all}
          options={{
            active: VIEW_LABEL.active,
            late: VIEW_LABEL.late,
            undelivered: VIEW_LABEL.undelivered,
          }}
          value={filters.view === 'all' ? '' : filters.view}
          onChange={(value) => setFilter('view', value || 'all')}
        />
        <FilterSelect
          label="Status"
          options={ORDER_LABEL}
          value={filters.status}
          onChange={(value) => setFilter('status', value)}
        />
        <FilterDay label="From" value={filters.from} onChange={(day) => setFilter('from', day)} />
        <FilterDay label="To" value={filters.to} onChange={(day) => setFilter('to', day)} />
        <SearchField hint="Order number, customer or restaurant" {...table} />
      </Filters>
      <DataTable
        query={query}
        getKey={({ id }) => id}
        columns={ORDER_COLUMNS}
        noun="order"
        empty={filters.view === 'late' ? 'Nothing is late.' : 'No orders match.'}
        page={table.page}
        onPage={table.setPage}
        className="min-w-[56rem]"
      />
    </>
  );
}
