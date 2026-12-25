'use client';

import { useAdminDeliveryPartners } from '@tastora/api-client/react';
import { RESTAURANT_STATUSES, type RestaurantStatus, type Vehicle } from '@tastora/types';
import { ButtonLink, Pager, QueryView, ScrollTable, SelectField, TextField } from '@tastora/ui';
import { useState } from 'react';
import { formatDate } from './format';
import { RestaurantStatusTag, STATUS_LABEL } from './restaurant-status';
import { useSearch } from './use-search';

const PAGE_SIZE = 20;

export const VEHICLE: Record<Vehicle, string> = {
  motorbike: 'Motorbike',
  scooter: 'Scooter',
  bicycle: 'Bicycle',
};

export function DeliveryPartnerTable() {
  // Opens on the ones that need a decision.
  const [status, setStatus] = useState<RestaurantStatus | ''>('in_review');
  const { text, setText, search, page, setPage } = useSearch();
  const query = useAdminDeliveryPartners({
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
          label="Search by name, contact or number plate"
          type="search"
          maxLength={100}
          className="w-full max-w-md"
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
      </div>
      <div className="mt-8">
        <QueryView query={query} loadingLabel="Loading delivery partners">
          {(data) =>
            data.items.length === 0 ? (
              <p>
                {search
                  ? `No delivery partners here match “${search}”.`
                  : status === 'in_review'
                    ? 'No delivery partners are waiting for review.'
                    : 'No delivery partners here yet.'}
              </p>
            ) : (
              <>
                <ScrollTable label="Delivery partners" aria-busy={query.isFetching}>
                  <table className="w-full min-w-[44rem] border-collapse text-left">
                    <thead>
                      <tr className="border-b-2 border-foreground">
                        <th className="py-2 pr-6">Partner</th>
                        <th className="py-2 pr-6">Vehicle</th>
                        <th className="py-2 pr-6">Sent for approval</th>
                        <th className="py-2">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.items.map((partner) => (
                        <tr key={partner.id} className="border-b border-border align-top">
                          <td className="py-3 pr-6">
                            <ButtonLink
                              variant="link"
                              href={`/delivery-partners/${partner.id}`}
                              className="min-h-0 justify-start text-left"
                            >
                              {partner.name ?? 'No name yet'}
                            </ButtonLink>
                            <span className="block text-muted-foreground">{partner.contact}</span>
                          </td>
                          <td className="py-3 pr-6">{VEHICLE[partner.vehicle]}</td>
                          <td className="py-3 pr-6">
                            {partner.submittedAt ? formatDate(partner.submittedAt) : 'Not yet'}
                          </td>
                          <td className="py-3">
                            <RestaurantStatusTag status={partner.status} />
                            {partner.isOnline && <span className="ml-3">Online</span>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </ScrollTable>
                <Pager
                  total={data.total}
                  page={page}
                  pageSize={PAGE_SIZE}
                  noun="delivery partner"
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
