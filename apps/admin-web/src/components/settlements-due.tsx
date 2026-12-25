'use client';

import { useSettlementsDue } from '@tastora/api-client/admin';
import { useAction, useApi, useInvalidate } from '@tastora/api-client/react';
import { formatPaise } from '@tastora/schemas';
import type { RestaurantDue } from '@tastora/types';
import { ActionError, Button, daysAgo, QueryView, ScrollTable, TextField } from '@tastora/ui';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

/** Works out what restaurants are owed for days that are over, and turns it into settlements. */
export function SettlementsDue() {
  const [until, setUntil] = useState(() => daysAgo(1));
  const [asked, setAsked] = useState(until);
  const query = useSettlementsDue(asked);
  return (
    <>
      <p className="mb-6 max-w-2xl">
        Delivered and paid orders are counted once, in the first settlement made after them. An
        order waits while its customer has an open question about it.
      </p>
      <TextField
        label="Orders up to"
        type="date"
        className="w-48"
        max={daysAgo(1)}
        value={until}
        error={until && until < daysAgo(0) ? undefined : 'Choose a day that’s over.'}
        onChange={({ target: { value } }) => {
          setUntil(value);
          if (value && value < daysAgo(0)) setAsked(value);
        }}
      />
      <div className="mt-8" aria-busy={query.isFetching}>
        <QueryView query={query} loadingLabel="Working out what’s owed">
          {(due) => <DueList key={asked} due={due} until={asked} />}
        </QueryView>
      </div>
    </>
  );
}

function DueList({ due, until }: { due: RestaurantDue[]; until: string }) {
  const { client } = useApi();
  const invalidate = useInvalidate();
  const router = useRouter();
  const { run, pending, error } = useAction();
  // Money can only go one way, so a restaurant that owes Tastora earns it back first.
  const payable = due.filter(({ amountPaise }) => amountPaise > 0);
  const [skipped, setSkipped] = useState<string[]>([]);
  const chosen = payable.filter(({ restaurantId }) => !skipped.includes(restaurantId));

  if (due.length === 0) return <p>Nothing is owed for these days.</p>;
  return (
    <>
      <ScrollTable label="Settlements due">
        <table className="w-full min-w-[46rem] border-collapse text-left">
          <thead>
            <tr className="border-b-2 border-foreground">
              <th className="py-2 pr-6">Restaurant</th>
              <th className="py-2 pr-6 text-right">Orders</th>
              <th className="py-2 pr-6 text-right">Earned</th>
              <th className="py-2 pr-6 text-right">Adjustments</th>
              <th className="py-2 text-right">To pay</th>
            </tr>
          </thead>
          <tbody>
            {due.map((row) => (
              <tr key={row.restaurantId} className="border-b border-border align-top">
                <td className="py-3 pr-6">
                  <label className="flex cursor-pointer items-start gap-3">
                    <input
                      type="checkbox"
                      className="mt-0.5 size-5 shrink-0 accent-leaf"
                      disabled={row.amountPaise <= 0 || pending}
                      checked={chosen.includes(row)}
                      onChange={(event) =>
                        setSkipped((ids) =>
                          event.target.checked
                            ? ids.filter((id) => id !== row.restaurantId)
                            : [...ids, row.restaurantId],
                        )
                      }
                    />
                    <span>
                      <strong>{row.restaurantName}</strong>
                      {row.heldCount > 0 && (
                        <span className="block text-muted-foreground">
                          {row.heldCount} more {row.heldCount === 1 ? 'order waits' : 'orders wait'}{' '}
                          for support to answer a question
                        </span>
                      )}
                    </span>
                  </label>
                </td>
                <td className="py-3 pr-6 text-right tabular-nums">{row.orderCount}</td>
                <td className="py-3 pr-6 text-right tabular-nums">
                  {formatPaise(row.earningPaise)}
                </td>
                <td className="py-3 pr-6 text-right tabular-nums">
                  {formatPaise(row.adjustmentsPaise)}
                </td>
                <td className="py-3 text-right font-bold tabular-nums">
                  {formatPaise(row.amountPaise)}
                  {row.amountPaise <= 0 && (
                    <span className="block font-normal text-muted-foreground">
                      {row.amountPaise < 0 ? 'Carried over' : 'Nothing to pay'}
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollTable>
      <p className="mt-6 text-xl font-bold" aria-live="polite">
        {formatPaise(chosen.reduce((sum, { amountPaise }) => sum + amountPaise, 0))} to{' '}
        {chosen.length} {chosen.length === 1 ? 'restaurant' : 'restaurants'}
      </p>
      <Button
        className="mt-4"
        disabled={pending || chosen.length === 0}
        onClick={() =>
          run(async () => {
            await client.createSettlements({
              until,
              restaurantIds: chosen.map(({ restaurantId }) => restaurantId),
            });
            await invalidate('admin-settlements', 'admin-commission', 'admin-dashboard');
            router.push('/settlements?status=pending');
          })
        }
      >
        {pending ? 'Creating' : 'Create settlements'}
      </Button>
      <ActionError message={error} />
    </>
  );
}
