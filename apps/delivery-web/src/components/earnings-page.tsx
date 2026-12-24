'use client';

import { useDeliveries, useEarnings } from '@tastora/api-client/react';
import { formatMeters, formatOrderNumber, formatPaise } from '@tastora/schemas';
import type { DeliveryRecord, Earned, Earnings, PartnerAccount } from '@tastora/types';
import { PageTitle, Pager, QueryView, Section } from '@tastora/ui';
import { useState } from 'react';
import { formatDateTime } from '@/lib/format';

const PAGE_SIZE = 20;

const PERIODS: { key: Exclude<keyof Earnings, 'account'>; label: string }[] = [
  { key: 'today', label: 'Today' },
  { key: 'thisWeek', label: 'This week' },
  { key: 'allTime', label: 'Since you started' },
];

export function EarningsPage() {
  return (
    <>
      <PageTitle>Earnings</PageTitle>
      <QueryView query={useEarnings()} loadingLabel="Loading earnings">
        {(earnings) => (
          <>
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b-2 border-foreground">
                  <th className="py-2 pr-4">Period</th>
                  <th className="py-2 pr-4 text-right">Deliveries</th>
                  <th className="py-2 text-right">You earned</th>
                </tr>
              </thead>
              <tbody>
                {PERIODS.map(({ key, label }) => (
                  <Period key={key} label={label} earned={earnings[key]} />
                ))}
              </tbody>
            </table>
            <Account
              account={earnings.account}
              hasCollected={earnings.allTime.collectedPaise > 0}
            />
          </>
        )}
      </QueryView>
      <Deliveries />
    </>
  );
}

const Period = ({ label, earned }: { label: string; earned: Earned }) => (
  <tr className="border-b border-border">
    <th className="py-3 pr-4 font-normal">{label}</th>
    <td className="py-3 pr-4 text-right tabular-nums">{earned.deliveries}</td>
    <td className="display-type py-3 text-right text-2xl tabular-nums">
      {formatPaise(earned.payPaise)}
    </td>
  </tr>
);

/** What Tastora and the partner owe each other, and the payments between them. */
function Account({
  account: { balancePaise, transfers },
  hasCollected,
}: {
  account: PartnerAccount;
  hasCollected: boolean;
}) {
  return (
    <Section title="Between you and Tastora">
      <p className="text-xl font-bold">
        {balancePaise > 0
          ? `Tastora owes you ${formatPaise(balancePaise)}`
          : balancePaise < 0
            ? `You owe Tastora ${formatPaise(-balancePaise)}`
            : 'Nobody owes anything'}
      </p>
      {hasCollected && (
        <p className="mt-2 max-w-xl">
          Cash from customers belongs to Tastora. We take what you earned off it, and settle the
          rest with you.
        </p>
      )}
      {transfers.length > 0 && (
        <ul aria-label="Payments" className="mt-5 divide-y divide-border border-y border-border">
          {transfers.map(({ id, kind, amountPaise, reference, createdAt }) => (
            <li key={id} className="flex items-start justify-between gap-6 py-3">
              <span className="min-w-0 break-words">
                {kind === 'paid_out' ? 'Paid to you' : 'Cash you handed over'}
                <span className="block text-muted-foreground">
                  {formatDateTime(createdAt)}, {reference}
                </span>
              </span>
              <span className="font-bold tabular-nums">{formatPaise(amountPaise)}</span>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function Deliveries() {
  const [page, setPage] = useState(1);
  const query = useDeliveries({ page, pageSize: PAGE_SIZE });
  return (
    <Section title="Deliveries">
      <QueryView query={query} loadingLabel="Loading deliveries">
        {({ items, total }) =>
          items.length === 0 ? (
            <p>Your finished deliveries appear here.</p>
          ) : (
            <>
              <ul
                aria-label="Deliveries"
                aria-busy={query.isFetching}
                className="divide-y divide-border border-y border-border"
              >
                {items.map((record) => (
                  <Row key={record.id} record={record} />
                ))}
              </ul>
              <Pager
                total={total}
                page={page}
                pageSize={PAGE_SIZE}
                noun="delivery"
                plural="deliveries"
                onPage={setPage}
              />
            </>
          )
        }
      </QueryView>
    </Section>
  );
}

function Row({ record }: { record: DeliveryRecord }) {
  return (
    <li className="flex items-start justify-between gap-6 py-4">
      <div className="min-w-0">
        <p className="font-semibold break-words">
          {record.restaurantName}, {record.branchName}
        </p>
        <p className="text-muted-foreground">
          {formatDateTime(record.endedAt)}, {formatMeters(record.distanceMeters)}, order{' '}
          <span className="whitespace-nowrap">{formatOrderNumber(record.orderNumber)}</span>
        </p>
        {record.status === 'undelivered' && (
          <p className="font-medium text-destructive">Couldn’t be delivered</p>
        )}
        {record.collectedPaise > 0 && <p>{formatPaise(record.collectedPaise)} taken in cash</p>}
      </div>
      <p className="text-lg font-bold tabular-nums">{formatPaise(record.payPaise)}</p>
    </li>
  );
}
