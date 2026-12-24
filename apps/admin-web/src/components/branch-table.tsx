'use client';

import { useAdminBranches } from '@tastora/api-client/admin';
import { useAction, useApi, useInvalidate } from '@tastora/api-client/react';
import type { AdminBranch } from '@tastora/types';
import { Button, ButtonLink, ProblemNotice, StatusTag, useCan } from '@tastora/ui';
import { useState } from 'react';
import { type Column, DataTable, Detail, Filters, SearchField } from './data-table';
import { ReasonDialog } from './reason-dialog';
import { RestaurantStatusTag } from './restaurant-status';
import { useTable } from './use-table';

function BranchState({ branch }: { branch: AdminBranch }) {
  if (branch.restaurantStatus !== 'approved') {
    return <RestaurantStatusTag status={branch.restaurantStatus} />;
  }
  if (!branch.isAcceptingOrders) return <StatusTag tone="bad">Paused</StatusTag>;
  return branch.isOpen ? (
    <StatusTag tone="good">Open</StatusTag>
  ) : (
    <StatusTag tone="neutral">Closed for now</StatusTag>
  );
}

export function BranchTable() {
  const table = useTable({});
  const can = useCan();
  const { client } = useApi();
  const invalidate = useInvalidate();
  const { run, pending, error } = useAction();
  const [pausing, setPausing] = useState<AdminBranch>();

  const columns: Column<AdminBranch>[] = [
    {
      heading: 'Branch',
      cell: ({ name, restaurantId, restaurantName }) => (
        <>
          <ButtonLink
            variant="link"
            href={`/restaurants/${restaurantId}`}
            className="min-h-0 justify-start text-left"
          >
            {restaurantName}
          </ButtonLink>
          <Detail>{name}</Detail>
        </>
      ),
    },
    {
      heading: 'Where',
      cell: ({ address, city, phone }) => (
        <>
          {address}, {city}
          <Detail>{phone}</Detail>
        </>
      ),
    },
    { heading: 'Status', cell: (branch) => <BranchState branch={branch} /> },
    { heading: 'Orders under way', isNumber: true, cell: ({ activeOrders }) => activeOrders },
  ];
  if (can('restaurants:review')) {
    columns.push({
      heading: 'Actions',
      hideHeading: true,
      isNumber: true,
      cell: (branch) => {
        const name = `${branch.restaurantName}, ${branch.name}`;
        return branch.isAcceptingOrders ? (
          <Button
            variant="link"
            className="min-h-0"
            aria-label={`Pause ${name}`}
            onClick={() => setPausing(branch)}
          >
            Pause
          </Button>
        ) : (
          <Button
            variant="link"
            className="min-h-0"
            aria-label={`Resume ${name}`}
            disabled={pending}
            onClick={() =>
              run(async () => {
                await client.setBranchAccepting(branch.id, { isAcceptingOrders: true });
                await invalidate('admin-branches');
              })
            }
          >
            Resume
          </Button>
        );
      },
    });
  }

  return (
    <>
      <Filters>
        <SearchField hint="Restaurant, branch, city or pincode" {...table} />
      </Filters>
      {error && (
        <div className="mt-6">
          <ProblemNotice message={error} />
        </div>
      )}
      <DataTable
        query={useAdminBranches(table.query)}
        getKey={({ id }) => id}
        columns={columns}
        noun="branch"
        plural="branches"
        empty="No branches match."
        page={table.page}
        onPage={table.setPage}
      />
      {pausing && (
        <ReasonDialog
          title={`Pause ${pausing.restaurantName}, ${pausing.name}?`}
          hint="For staff. The branch gets no new orders until someone resumes it. The owner can do that too."
          submitLabel="Pause branch"
          onSubmit={async (reason) => {
            await client.setBranchAccepting(pausing.id, { isAcceptingOrders: false, reason });
            await invalidate('admin-branches');
          }}
          onClose={() => setPausing(undefined)}
        />
      )}
    </>
  );
}
