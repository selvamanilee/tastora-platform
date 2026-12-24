'use client';

import { useBranches } from '@tastora/api-client/react';
import { ButtonLink, QueryView, StatusTag } from '@tastora/ui';
import { OrdersSwitch } from './orders-switch';
import { PageTitle } from './parts';

export function BranchList() {
  const query = useBranches();
  return (
    <>
      <PageTitle action={<ButtonLink href="/branches/new">Add a branch</ButtonLink>}>
        Branches
      </PageTitle>
      <QueryView query={query} loadingLabel="Loading branches">
        {(branches) =>
          branches.length === 0 ? (
            <p className="max-w-xl text-lg">
              Add the first place you cook. Each branch has its own hours, delivery area and
              sold-out items. They all share one menu.
            </p>
          ) : (
            <ul className="divide-y divide-border border-y border-border">
              {branches.map((branch) => (
                <li
                  key={branch.id}
                  className="flex flex-wrap items-center justify-between gap-x-10 gap-y-2 py-4"
                >
                  <div>
                    <ButtonLink
                      variant="link"
                      href={`/branches/${branch.id}`}
                      className="min-h-0 text-lg"
                    >
                      {branch.name}
                    </ButtonLink>
                    <p>
                      {branch.addressLine}, {branch.city} {branch.pincode}
                    </p>
                    {branch.hours.length === 0 && (
                      <StatusTag tone="waiting">No opening hours</StatusTag>
                    )}
                  </div>
                  <OrdersSwitch branch={branch} />
                </li>
              ))}
            </ul>
          )
        }
      </QueryView>
    </>
  );
}
