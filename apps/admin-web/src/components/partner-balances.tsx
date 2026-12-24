'use client';

import { usePartnerBalances } from '@tastora/api-client/admin';
import { formatPaise } from '@tastora/schemas';
import type { PartnerBalance } from '@tastora/types';
import { Button, ButtonLink, useCan } from '@tastora/ui';
import { useState } from 'react';
import { type Column, DataTable, Detail, Filters, FilterSelect, SearchField } from './data-table';
import { describeBalance, TransferDialog } from './transfer-dialog';
import { useTable } from './use-table';

export function PartnerBalances() {
  const table = useTable({ show: '' as 'owed' | 'holding' | '' });
  const can = useCan();
  const [paying, setPaying] = useState<PartnerBalance>();
  const columns: Column<PartnerBalance>[] = [
    {
      heading: 'Delivery partner',
      cell: ({ partnerId, name, phone }) => (
        <>
          {can('delivery-partners:read') ? (
            <ButtonLink
              variant="link"
              href={`/delivery-partners/${partnerId}`}
              className="min-h-0 justify-start text-left"
            >
              {name ?? 'No name yet'}
            </ButtonLink>
          ) : (
            <strong>{name ?? 'No name yet'}</strong>
          )}
          <Detail>{phone}</Detail>
        </>
      ),
    },
    { heading: 'Earned', isNumber: true, cell: ({ earnedPaise }) => formatPaise(earnedPaise) },
    {
      heading: 'Cash taken',
      isNumber: true,
      cell: ({ collectedPaise }) => formatPaise(collectedPaise),
    },
    {
      heading: 'Now',
      isNumber: true,
      cell: ({ balancePaise }) => <strong>{describeBalance(balancePaise)}</strong>,
    },
  ];
  if (can('settlements:manage')) {
    columns.push({
      heading: 'Actions',
      hideHeading: true,
      isNumber: true,
      cell: (partner) => (
        <Button
          variant="link"
          className="min-h-0"
          aria-label={`Record a payment with ${partner.name ?? partner.phone}`}
          onClick={() => setPaying(partner)}
        >
          Record payment
        </Button>
      ),
    });
  }
  return (
    <>
      <p className="mb-6 max-w-2xl">
        Partners keep the cash that customers pay them. What they earned comes off it, and the rest
        is settled here.
      </p>
      <Filters>
        <FilterSelect
          label="Show"
          all="Everyone"
          options={{ owed: 'Tastora owes them', holding: 'They owe Tastora' }}
          value={table.filters.show}
          onChange={(show) => table.setFilter('show', show)}
        />
        <SearchField hint="Name or phone" {...table} />
      </Filters>
      <DataTable
        query={usePartnerBalances({ ...table.query, show: table.filters.show || 'all' })}
        getKey={({ partnerId }) => partnerId}
        columns={columns}
        noun="delivery partner"
        empty={table.isNarrowed ? 'Nobody matches.' : 'Nobody has delivered anything yet.'}
        page={table.page}
        onPage={table.setPage}
        className="min-w-[52rem]"
      />
      {paying && (
        <TransferDialog
          partner={{
            id: paying.partnerId,
            name: paying.name ?? 'this partner',
            balancePaise: paying.balancePaise,
          }}
          onClose={() => setPaying(undefined)}
        />
      )}
    </>
  );
}
