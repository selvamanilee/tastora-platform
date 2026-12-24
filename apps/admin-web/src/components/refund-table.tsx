'use client';

import { useRefunds } from '@tastora/api-client/react';
import { formatPaise } from '@tastora/schemas';
import { type AdminRefund, REFUND_STATUSES, type RefundStatus } from '@tastora/types';
import { ButtonLink } from '@tastora/ui';
import { useSearchParams } from 'next/navigation';
import { type Column, DataTable, Detail, Filters, FilterSelect, SearchField } from './data-table';
import { formatDate } from './format';
import { REASON_LABEL, REFUND_LABEL, RefundTag } from './payment-labels';
import { pick, useTable } from './use-table';

const COLUMNS: Column<AdminRefund>[] = [
  {
    heading: 'Payment',
    cell: ({ paymentId, restaurantName, createdAt }) => (
      <>
        <ButtonLink
          variant="link"
          href={`/payments/${paymentId}`}
          className="min-h-0 justify-start text-left"
        >
          {restaurantName}
        </ButtonLink>
        <Detail>{formatDate(createdAt)}</Detail>
      </>
    ),
  },
  {
    heading: 'Why',
    cell: ({ note, reason, requestedBy }) => (
      <>
        {note || REASON_LABEL[reason]}
        {requestedBy && <Detail>{requestedBy}</Detail>}
      </>
    ),
  },
  {
    heading: 'Status',
    cell: ({ status, failureReason }) => (
      <>
        <RefundTag status={status} />
        {failureReason && <span className="mt-1 block">{failureReason}</span>}
      </>
    ),
  },
  { heading: 'Amount', isNumber: true, cell: ({ amountPaise }) => formatPaise(amountPaise) },
];

export function RefundTable() {
  const status = pick(REFUND_STATUSES, useSearchParams().get('status')) ?? '';
  return <Table key={status} status={status} />;
}

function Table({ status }: { status: RefundStatus | '' }) {
  const table = useTable({ status });
  return (
    <>
      <p className="mb-6 max-w-2xl">
        To refund a payment, open it from Payments. A refund that failed can be sent again from
        there.
      </p>
      <Filters>
        <FilterSelect
          label="Status"
          options={REFUND_LABEL}
          value={table.filters.status}
          onChange={(value) => table.setFilter('status', value)}
        />
        <SearchField hint="Order number, customer or restaurant" {...table} />
      </Filters>
      <DataTable
        query={useRefunds(table.query)}
        getKey={({ id }) => id}
        columns={COLUMNS}
        noun="refund"
        empty={table.isNarrowed ? 'No refunds match.' : 'No refunds yet.'}
        page={table.page}
        onPage={table.setPage}
      />
    </>
  );
}
