'use client';

import {
  useOwnSettlement,
  useOwnSettlements,
  useRestaurantAccount,
} from '@tastora/api-client/react';
import { formatPaise } from '@tastora/schemas';
import type { RestaurantAccount } from '@tastora/types';
import {
  BackLink,
  ButtonLink,
  formatDateTime,
  formatDay,
  PageTitle,
  Pager,
  QueryView,
  Section,
  SettlementContents,
  SettlementTag,
} from '@tastora/ui';
import { useState } from 'react';

const PAGE_SIZE = 20;

/** What Tastora paid the restaurant, and what it still owes. */
export function SettlementList() {
  const [page, setPage] = useState(1);
  const query = useOwnSettlements({ page, pageSize: PAGE_SIZE });
  return (
    <>
      <PageTitle>Settlements</PageTitle>
      <QueryView query={useRestaurantAccount()} loadingLabel="Loading what you’re owed">
        {(account) => <Account account={account} />}
      </QueryView>
      <Section title="Payments from Tastora">
        <QueryView query={query} loadingLabel="Loading settlements">
          {({ items, total }) =>
            items.length === 0 ? (
              <p>None yet. We’ll list each payment here, with the orders in it.</p>
            ) : (
              <>
                <ul
                  aria-label="Settlements"
                  aria-busy={query.isFetching}
                  className="max-w-3xl divide-y divide-border border-y border-border"
                >
                  {items.map((settlement) => (
                    <li
                      key={settlement.id}
                      className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2 py-4"
                    >
                      <div>
                        <ButtonLink
                          variant="link"
                          href={`/settlements/${settlement.id}`}
                          className="min-h-0 text-lg"
                        >
                          Orders up to {formatDay(settlement.until)}
                        </ButtonLink>
                        <p className="text-muted-foreground">
                          {settlement.closedAt
                            ? `Paid ${formatDateTime(settlement.closedAt)}, ${settlement.reference}`
                            : `Prepared ${formatDateTime(settlement.createdAt)}`}
                        </p>
                      </div>
                      <div className="flex items-center gap-4">
                        <SettlementTag status={settlement.status} />
                        <span className="text-lg font-bold tabular-nums">
                          {formatPaise(settlement.amountPaise)}
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
                <Pager
                  total={total}
                  page={page}
                  pageSize={PAGE_SIZE}
                  noun="settlement"
                  onPage={setPage}
                />
              </>
            )
          }
        </QueryView>
      </Section>
    </>
  );
}

function Account({ account: { unsettledPaise, basisPoints } }: { account: RestaurantAccount }) {
  return (
    <>
      <p className="text-xl font-bold">
        {unsettledPaise < 0
          ? `You owe Tastora ${formatPaise(-unsettledPaise)}`
          : `${formatPaise(unsettledPaise)} earned since your last settlement`}
      </p>
      <p className="mt-2 max-w-2xl">
        {unsettledPaise < 0
          ? 'We take it off what you earn next, so there’s nothing to send us.'
          : 'An order is included once it’s delivered and paid for, and any question about it is answered.'}{' '}
        New orders pay Tastora {basisPoints / 100}% of the price of the food.
      </p>
    </>
  );
}

export function SettlementView({ id }: { id: string }) {
  return (
    <>
      <BackLink href="/settlements">All settlements</BackLink>
      <QueryView query={useOwnSettlement(id)} loadingLabel="Loading settlement">
        {(settlement) => (
          <>
            <SettlementTag status={settlement.status} />
            <h1 className="display-type mt-3 text-4xl">
              {formatPaise(settlement.amountPaise)} for orders up to {formatDay(settlement.until)}
            </h1>
            {settlement.closedAt && (
              <p className="mt-3 text-lg">
                Paid {formatDateTime(settlement.closedAt)}, bank reference {settlement.reference}
              </p>
            )}
            <SettlementContents settlement={settlement} />
          </>
        )}
      </QueryView>
    </>
  );
}
