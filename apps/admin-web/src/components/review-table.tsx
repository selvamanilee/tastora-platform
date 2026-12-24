'use client';

import { useAdminReviews } from '@tastora/api-client/admin';
import { useAction, useApi, useInvalidate } from '@tastora/api-client/react';
import type { AdminReview } from '@tastora/types';
import { Button, ProblemNotice } from '@tastora/ui';
import { useState } from 'react';
import { type Column, DataTable, Detail, Filters, FilterSelect, SearchField } from './data-table';
import { formatDate } from './format';
import { ReasonDialog } from './reason-dialog';
import { useTable } from './use-table';

export function ReviewTable() {
  const table = useTable({ isHidden: '' as 'true' | 'false' | '' });
  const { client } = useApi();
  const invalidate = useInvalidate();
  const { run, pending, error } = useAction();
  const [hiding, setHiding] = useState<AdminReview>();

  const columns: Column<AdminReview>[] = [
    {
      heading: 'Review',
      cell: ({ rating, comment, authorName, updatedAt }) => (
        <div className="max-w-xl">
          <strong>{rating} out of 5</strong>
          {comment && <p className="break-words whitespace-pre-line">{comment}</p>}
          <Detail>
            {authorName ?? 'No name'}, {formatDate(updatedAt)}
          </Detail>
        </div>
      ),
    },
    { heading: 'Restaurant', cell: ({ restaurantName }) => restaurantName },
    {
      heading: 'Seen by',
      cell: ({ hiddenReason }) =>
        hiddenReason ? (
          <>
            Only its author
            <Detail>{hiddenReason}</Detail>
          </>
        ) : (
          'Everyone'
        ),
    },
    {
      heading: 'Actions',
      hideHeading: true,
      isNumber: true,
      cell: (review) => {
        const name = `the review by ${review.authorName ?? 'someone'}`;
        return review.hiddenReason ? (
          <Button
            variant="link"
            className="min-h-0"
            aria-label={`Show ${name}`}
            disabled={pending}
            onClick={() =>
              run(async () => {
                await client.showReview(review.id);
                await invalidate('admin-reviews');
              })
            }
          >
            Show
          </Button>
        ) : (
          <Button
            variant="link"
            className="min-h-0"
            aria-label={`Hide ${name}`}
            onClick={() => setHiding(review)}
          >
            Hide
          </Button>
        );
      },
    },
  ];

  return (
    <>
      <p className="mb-6 max-w-2xl">
        Hide a review that’s abusive, or shares someone’s private details. A bad rating isn’t a
        reason. A hidden review doesn’t count towards the restaurant’s rating.
      </p>
      <Filters>
        <SearchField hint="Restaurant or words in the review" {...table} />
        <FilterSelect
          label="Show"
          options={{ false: 'Public', true: 'Hidden' }}
          value={table.filters.isHidden}
          onChange={(value) => table.setFilter('isHidden', value)}
        />
      </Filters>
      {error && (
        <div className="mt-6">
          <ProblemNotice message={error} />
        </div>
      )}
      <DataTable
        query={useAdminReviews(table.query)}
        getKey={({ id }) => id}
        columns={columns}
        noun="review"
        empty={table.isNarrowed ? 'No reviews match.' : 'No reviews yet.'}
        page={table.page}
        onPage={table.setPage}
      />
      {hiding && (
        <ReasonDialog
          title="Hide this review?"
          hint="The author sees this."
          submitLabel="Hide review"
          onSubmit={async (reason) => {
            await client.hideReview(hiding.id, { reason });
            await invalidate('admin-reviews');
          }}
          onClose={() => setHiding(undefined)}
        />
      )}
    </>
  );
}
