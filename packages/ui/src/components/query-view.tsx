'use client';

import type { ReactNode } from 'react';
import { Button } from './button';
import { ProblemNotice } from './problem-notice';
import { Skeleton } from './skeleton';

interface Query<T> {
  data: T | undefined;
  error: Error | null;
  isFetching: boolean;
  refetch: () => unknown;
}

/** Shows `children` once there is data, and handles loading and failure until then. */
export function QueryView<T>({
  query: { data, error, isFetching, refetch },
  loadingLabel,
  children,
}: {
  query: Query<T>;
  loadingLabel: string;
  children: (data: T) => ReactNode;
}) {
  // Data that was already loaded stays on screen when refreshing it fails.
  if (data !== undefined) return children(data);
  if (error) {
    return (
      <ProblemNotice message={error.message}>
        <Button onClick={() => refetch()} disabled={isFetching}>
          {isFetching ? 'Loading' : 'Load again'}
        </Button>
      </ProblemNotice>
    );
  }
  return (
    <div role="status" className="space-y-3">
      <span className="sr-only">{loadingLabel}</span>
      {Array.from({ length: 4 }, (_, i) => (
        <Skeleton key={i} className="h-14 w-full" />
      ))}
    </div>
  );
}
