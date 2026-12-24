'use client';

import { useAdminRestaurant, useApi, useAuth, useInvalidate } from '@tastora/api-client/react';
import { formatPaise } from '@tastora/schemas';
import type { AdminRestaurant, Branch, DocumentType } from '@tastora/types';
import { Button, ButtonLink, FoodMark, Photo, QueryView, useCan } from '@tastora/ui';
import { useState } from 'react';
import { AdjustmentDialog } from './adjustment-dialog';
import { formatDate, formatMinutes } from './format';
import { RestaurantStatusTag } from './restaurant-status';
import { Decision, DocumentRow, Fact, ReviewSection as Section } from './review-parts';

const DOCUMENTS: Record<DocumentType, string> = {
  fssai_license: 'FSSAI licence',
  pan_card: 'PAN card',
  gst_certificate: 'GST certificate',
};
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function RestaurantReview({ id }: { id: string }) {
  const query = useAdminRestaurant(id);
  return (
    <QueryView query={query} loadingLabel="Loading restaurant">
      {(restaurant) => <Review restaurant={restaurant} />}
    </QueryView>
  );
}

function Review({ restaurant }: { restaurant: AdminRestaurant }) {
  const auth = useAuth();
  const canReview =
    auth.status === 'signed-in' && auth.user.permissions.includes('restaurants:review');
  const can = useCan();
  const [adjusting, setAdjusting] = useState(false);
  const { owner, branches, menu } = restaurant;
  const { client } = useApi();
  const invalidate = useInvalidate();
  const refresh = () => invalidate('admin-restaurants');
  const ownerText = [owner.name, owner.email, owner.phone].filter(Boolean).join(', ');
  /** Does it to this restaurant, then shows what became of it. */
  const then =
    <T extends unknown[]>(act: (id: string, ...rest: T) => Promise<unknown>) =>
    async (...rest: T) => {
      await act(restaurant.id, ...rest);
      await refresh();
    };

  return (
    <>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <h1 className="display-type text-4xl">{restaurant.name}</h1>
        <RestaurantStatusTag status={restaurant.status} />
      </div>
      {restaurant.statusReason && (
        <p className="mt-4 max-w-2xl border-l-4 border-destructive pl-4 whitespace-pre-line">
          {restaurant.statusReason}
        </p>
      )}
      {canReview && (
        <Decision
          noun="restaurant"
          name={restaurant.name}
          subject={restaurant}
          suspendHint="The owner sees this. Customers stop seeing the restaurant at once."
          actions={{
            approve: then(client.approveRestaurant),
            reject: then(client.rejectRestaurant),
            suspend: then(client.suspendRestaurant),
            reinstate: then(client.reinstateRestaurant),
          }}
        />
      )}
      {can('settlements:manage') && (
        <div className="mt-4">
          <Button variant="link" onClick={() => setAdjusting(true)}>
            Adjust what it earns
          </Button>
          {adjusting && (
            <AdjustmentDialog restaurant={restaurant} onClose={() => setAdjusting(false)} />
          )}
        </div>
      )}

      <Section title="Details">
        <dl className="grid max-w-3xl gap-x-10 gap-y-4 sm:grid-cols-2">
          <Fact label="Owner">
            {can('users:read') ? (
              <ButtonLink
                variant="link"
                href={`/users/${owner.id}`}
                className="min-h-0 text-left break-words"
              >
                {ownerText}
              </ButtonLink>
            ) : (
              ownerText
            )}
          </Fact>
          <Fact label="Sent for approval">
            {restaurant.submittedAt ? formatDate(restaurant.submittedAt) : 'Not yet'}
          </Fact>
          <Fact label="FSSAI licence number">{restaurant.fssaiNumber}</Fact>
          <Fact label="GSTIN">{restaurant.gstin ?? 'Not registered'}</Fact>
          <Fact label="Cuisines">{restaurant.cuisines.map((c) => c.name).join(', ')}</Fact>
          <Fact label="Description">{restaurant.description || 'None'}</Fact>
        </dl>
        {restaurant.coverImageId && (
          <Photo
            id={restaurant.coverImageId}
            alt={`${restaurant.name} cover`}
            className="mt-6 aspect-video w-full max-w-sm"
          />
        )}
      </Section>

      <Section title="Documents">
        {restaurant.documents.length === 0 ? (
          <p>None uploaded yet.</p>
        ) : (
          <ul className="max-w-3xl divide-y divide-border border-y border-border">
            {restaurant.documents.map((document) => (
              <DocumentRow
                key={document.id}
                name={DOCUMENTS[document.type]}
                document={document}
                canOpen={canReview}
                isInReview={restaurant.status === 'in_review'}
                open={() => client.openDocument(restaurant.id, document.id)}
                review={async (input) => {
                  await client.reviewDocument(restaurant.id, document.id, input);
                  await refresh();
                }}
              />
            ))}
          </ul>
        )}
      </Section>

      <Section title="Branches">
        {branches.length === 0 ? (
          <p>None added yet.</p>
        ) : (
          <ul className="max-w-3xl space-y-6">
            {branches.map((branch) => (
              <BranchSummary key={branch.id} branch={branch} />
            ))}
          </ul>
        )}
      </Section>

      <Section title="Menu">
        {menu.length === 0 ? (
          <p>Nothing added yet.</p>
        ) : (
          <div className="max-w-3xl space-y-6">
            {menu.map((category) => (
              <div key={category.id}>
                <h3 className="font-semibold">{category.name}</h3>
                <ul className="divide-y divide-border">
                  {category.items.map((item) => (
                    <li key={item.id} className="flex items-center gap-2.5 py-2">
                      <FoodMark type={item.foodType} />
                      <span className="flex-1">{item.name}</span>
                      <span>{formatPaise(item.pricePaise)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </Section>
    </>
  );
}

function BranchSummary({ branch }: { branch: Branch }) {
  const { latitude, longitude } = branch;
  return (
    <li>
      <h3 className="font-semibold">{branch.name}</h3>
      <p>
        {branch.addressLine}, {branch.city}, {branch.state} {branch.pincode}
      </p>
      <p>
        {branch.phone}, delivers up to {branch.deliveryRadiusMeters / 1000} km.{' '}
        <a
          href={`https://www.openstreetmap.org/?mlat=${latitude}&mlon=${longitude}#map=17/${latitude}/${longitude}`}
          target="_blank"
          rel="noreferrer"
          className="font-semibold underline underline-offset-4"
        >
          Check the location on a map
        </a>
      </p>
      <p className="text-muted-foreground">
        {branch.hours.length === 0
          ? 'No opening hours'
          : branch.hours
              .map(
                (h) => `${DAYS[h.day]} ${formatMinutes(h.opensAt)} to ${formatMinutes(h.closesAt)}`,
              )
              .join(', ')}
      </p>
    </li>
  );
}
