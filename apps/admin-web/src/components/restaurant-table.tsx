'use client';

import { useAdminRestaurants } from '@tastora/api-client/react';
import { RESTAURANT_STATUSES, type RestaurantStatus } from '@tastora/types';
import { ButtonLink, QueryView, SelectField, TextField } from '@tastora/ui';
import { useState } from 'react';
import { formatDate } from './format';
import { Pager } from './pager';
import { RestaurantStatusTag, STATUS_LABEL } from './restaurant-status';
import { useSearch } from './use-search';

const PAGE_SIZE = 20;

export function RestaurantTable() {
  // Opens on the ones that need a decision.
  const [status, setStatus] = useState<RestaurantStatus | ''>('in_review');
  const { text, setText, search, page, setPage } = useSearch();
  const query = useAdminRestaurants({
    status: status || undefined,
    search,
    page,
    pageSize: PAGE_SIZE,
  });

  return (
    <>
      <div className="flex flex-wrap gap-6">
        <SelectField
          label="Status"
          className="w-60"
          value={status}
          onChange={(event) => {
            setStatus(event.target.value as RestaurantStatus | '');
            setPage(1);
          }}
        >
          <option value="">All</option>
          {RESTAURANT_STATUSES.map((value) => (
            <option key={value} value={value}>
              {STATUS_LABEL[value]}
            </option>
          ))}
        </SelectField>
        <TextField
          label="Search by name, FSSAI number or owner"
          type="search"
          maxLength={100}
          className="w-full max-w-md"
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
      </div>
      <div className="mt-8">
        <QueryView query={query} loadingLabel="Loading restaurants">
          {(data) =>
            data.items.length === 0 ? (
              <p>
                {search
                  ? `No restaurants here match “${search}”.`
                  : status === 'in_review'
                    ? 'No restaurants are waiting for review.'
                    : 'No restaurants here yet.'}
              </p>
            ) : (
              <>
                <div className="relative overflow-x-auto" aria-busy={query.isFetching}>
                  <table className="w-full min-w-[44rem] border-collapse text-left">
                    <thead>
                      <tr className="border-b-2 border-foreground">
                        <th className="py-2 pr-6">Restaurant</th>
                        <th className="py-2 pr-6">Owner</th>
                        <th className="py-2 pr-6">Sent for approval</th>
                        <th className="py-2">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.items.map((restaurant) => (
                        <tr key={restaurant.id} className="border-b border-border align-top">
                          <td className="py-3 pr-6">
                            <ButtonLink
                              variant="link"
                              href={`/restaurants/${restaurant.id}`}
                              className="min-h-0 justify-start text-left"
                            >
                              {restaurant.name}
                            </ButtonLink>
                          </td>
                          <td className="py-3 pr-6">
                            {restaurant.ownerName ?? 'No name yet'}
                            <span className="block text-muted-foreground">
                              {restaurant.ownerContact}
                            </span>
                          </td>
                          <td className="py-3 pr-6">
                            {restaurant.submittedAt
                              ? formatDate(restaurant.submittedAt)
                              : 'Not yet'}
                          </td>
                          <td className="py-3">
                            <RestaurantStatusTag status={restaurant.status} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <Pager
                  total={data.total}
                  page={page}
                  pageSize={PAGE_SIZE}
                  noun="restaurant"
                  onPage={setPage}
                />
              </>
            )
          }
        </QueryView>
      </div>
    </>
  );
}
