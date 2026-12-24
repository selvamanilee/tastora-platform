'use client';

import { useLiveConnection, usePlatformStatus } from '@tastora/api-client/react';
import { Button } from './button';
import { Skeleton } from './skeleton';

type RowState = 'working' | 'down' | 'checking';

const STATE_LABEL: Record<RowState, string> = {
  working: 'Working',
  down: 'Not working',
  checking: 'Checking',
};

const timeFormat = new Intl.DateTimeFormat('en-IN', {
  timeStyle: 'medium',
  timeZone: 'Asia/Kolkata',
});

export function SystemStatus() {
  const status = usePlatformStatus();
  const live = useLiveConnection();

  // After a failed refresh the previous answer is out of date, so don't show it as current.
  const services = status.isError ? undefined : status.data?.services;
  const fromService = (state: 'up' | 'down' | undefined): RowState =>
    state === undefined ? 'checking' : state === 'up' ? 'working' : 'down';

  const rows: { name: string; purpose: string; state: RowState }[] = [
    {
      name: 'Live updates',
      purpose: 'The connection that carries changes as they happen',
      state: live === 'connected' ? 'working' : live === 'connecting' ? 'checking' : 'down',
    },
    {
      name: 'Records',
      purpose: 'Stores restaurants, menus and orders',
      state: fromService(services?.database),
    },
    {
      name: 'Fast lookup',
      purpose: 'Keeps frequently used data close at hand',
      state: fromService(services?.cache),
    },
    {
      name: 'Background work',
      purpose: 'Handles messages and other queued tasks',
      state: fromService(services?.worker),
    },
  ];

  return (
    <section aria-labelledby="system-status" className="max-w-2xl">
      <h2 id="system-status" className="text-2xl font-bold">
        System status
      </h2>

      {status.isError ? (
        <div role="alert" className="mt-4 rounded-md border-2 border-destructive p-5">
          <p className="font-semibold text-destructive">{status.error.message}</p>
          <p className="mt-1">This page keeps checking and will update when the service is back.</p>
          <Button className="mt-4" onClick={() => status.refetch()} disabled={status.isFetching}>
            {status.isFetching ? 'Checking' : 'Check again'}
          </Button>
        </div>
      ) : (
        <>
          <ul className="mt-4 divide-y divide-border border-y border-border">
            {rows.map((row) => (
              <li key={row.name} className="flex items-center justify-between gap-6 py-4">
                <div>
                  <p className="font-semibold">{row.name}</p>
                  <p className="text-muted-foreground">{row.purpose}</p>
                </div>
                <StateBadge state={row.state} />
              </li>
            ))}
          </ul>
          <p className="mt-3 min-h-6 text-muted-foreground">
            {status.data &&
              `Last checked at ${timeFormat.format(new Date(status.data.checkedAt))} IST`}
          </p>
        </>
      )}
    </section>
  );
}

function StateBadge({ state }: { state: RowState }) {
  if (state === 'checking') {
    return (
      <span className="shrink-0">
        <span className="sr-only">{STATE_LABEL.checking}</span>
        <Skeleton className="h-6 w-24" />
      </span>
    );
  }
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-2 font-semibold ${state === 'working' ? 'text-leaf' : 'text-destructive'}`}
    >
      <svg aria-hidden viewBox="0 0 16 16" className="size-4 fill-none stroke-current stroke-[2.5]">
        <path
          d={
            state === 'working'
              ? 'M2.5 8.5 6.5 12.5 13.5 4'
              : 'M3.5 3.5 12.5 12.5 M12.5 3.5 3.5 12.5'
          }
        />
      </svg>
      {STATE_LABEL[state]}
    </span>
  );
}
