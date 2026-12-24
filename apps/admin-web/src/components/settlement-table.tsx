'use client';

import { useSettlements } from '@tastora/api-client/admin';
import { formatPaise } from '@tastora/schemas';
import { SETTLEMENT_STATUSES, type SettlementStatus, type SettlementSummary } from '@tastora/types';
import { ButtonLink, SettlementTag } from '@tastora/ui';
import { useSearchParams } from 'next/navigation';
import { type Column, DataTable, Detail, Filters, FilterSelect, SearchField } from './data-table';
import { formatDate, formatDay } from './format';
import { pick, useTable } from './use-table';

const COLUMNS: Column<SettlementSummary>[] = [
  {
    heading: 'Restaurant',
    cell: ({ id, restaurantName, until }) => (
      <>
        <ButtonLink
          variant="link"
          href={`/settlements/${id}`}
          className="min-h-0 justify-start text-left"
        >
          {restaurantName}
        </ButtonLink>
        <Detail>Orders up to {formatDay(until)}</Detail>
      </>
    ),
  },
  { heading: 'Status', cell: ({ status }) => <SettlementTag status={status} /> },
  {
    heading: 'When',
    cell: ({ status, createdAt, closedAt, reference }) => (
      <>
        {status === 'paid' && closedAt ? `Paid ${formatDate(closedAt)}` : formatDate(createdAt)}
        {reference && <Detail>{reference}</Detail>}
      </>
    ),
  },
  { heading: 'Orders', isNumber: true, cell: ({ orderCount }) => orderCount },
  { heading: 'Amount', isNumber: true, cell: ({ amountPaise }) => formatPaise(amountPaise) },
];

export function SettlementTable() {
  const status = pick(SETTLEMENT_STATUSES, useSearchParams().get('status')) ?? '';
  return <Table key={status} status={status} />;
}

function Table({ status }: { status: SettlementStatus | '' }) {
  const table = useTable({ status });
  return (
    <>
      <Filters>
        <FilterSelect
          label="Status"
          options={{ pending: 'To be paid', paid: 'Paid', cancelled: 'Cancelled' }}
          value={table.filters.status}
          onChange={(value) => table.setFilter('status', value)}
        />
        <SearchField hint="Restaurant or bank reference" {...table} />
      </Filters>
      <DataTable
        query={useSettlements(table.query)}
        getKey={({ id }) => id}
        columns={COLUMNS}
        noun="settlement"
        empty={table.isNarrowed ? 'No settlements match.' : 'No settlements yet.'}
        page={table.page}
        onPage={table.setPage}
      />
    </>
  );
}
