'use client';

import type { Page } from '@tastora/types';
import { Button, QueryView } from '@tastora/ui';
import type { ReactNode } from 'react';

interface GrowingQuery<T> {
  data: { pages: Page<T>[] } | undefined;
  error: Error | null;
  isFetching: boolean;
  isFetchingNextPage: boolean;
  hasNextPage: boolean;
  refetch: () => unknown;
  fetchNextPage: () => unknown;
}

/** A list with “Show more”, and what to show while loading, when empty and after a failure. */
export function GrowingList<T>({
  query,
  loadingLabel,
  empty,
  children,
}: {
  query: GrowingQuery<T>;
  loadingLabel: string;
  empty: ReactNode;
  children: (items: T[], total: number) => ReactNode;
}) {
  return (
    <QueryView query={query} loadingLabel={loadingLabel}>
      {({ pages }) => {
        const items = pages.flatMap((page) => page.items);
        if (items.length === 0) return empty;
        return (
          <>
            {children(items, pages.at(-1)!.total)}
            {query.hasNextPage && (
              <div className="mt-8">
                {query.error && (
                  <p role="alert" className="mb-3 font-semibold text-destructive">
                    {query.error.message}
                  </p>
                )}
                <Button
                  variant="outline"
                  onClick={() => query.fetchNextPage()}
                  disabled={query.isFetchingNextPage}
                >
                  {query.isFetchingNextPage ? 'Loading' : 'Show more'}
                </Button>
              </div>
            )}
          </>
        );
      }}
    </QueryView>
  );
}
