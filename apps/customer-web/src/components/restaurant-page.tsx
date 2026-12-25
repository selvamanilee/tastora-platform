'use client';

import { ApiError } from '@tastora/api-client';
import { usePublicRestaurant } from '@tastora/api-client/react';
import { isOpenAt, nextOpening } from '@tastora/schemas';
import type { PublicBranch, PublicRestaurant } from '@tastora/types';
import { Button, ButtonLink, FoodMark, Photo, QueryView, StatusTag } from '@tastora/ui';
import { useState } from 'react';
import { DAYS, formatDistance, formatMinutes } from '@/lib/format';
import { useTitle } from '@/lib/hooks';
import { useChosenLocation } from '@/lib/location';
import { CartBar } from './cart-link';
import { FavouriteButton } from './favourite-button';
import { LocationDialog } from './location-picker';
import { Menu } from './menu';
import { PageBody } from './page-body';
import { Plate } from './plate';
import { cuisineNames, RatingText } from './restaurant-facts';
import { Reviews } from './reviews';
import { SiteHeader } from './site-header';

export function RestaurantPage({ slug }: { slug: string }) {
  const { point } = useChosenLocation();
  const query = usePublicRestaurant(slug, point);
  useTitle(query.data?.name);

  return (
    <>
      <SiteHeader />
      <PageBody>
        {query.error instanceof ApiError && query.error.status === 404 ? (
          <NotFound />
        ) : (
          <QueryView query={query} loadingLabel="Loading the restaurant">
            {(restaurant) => <Restaurant restaurant={restaurant} />}
          </QueryView>
        )}
      </PageBody>
    </>
  );
}

function NotFound() {
  return (
    <>
      <h1 className="display-type text-4xl">This restaurant isn’t on Tastora</h1>
      <p className="mt-4 max-w-xl text-lg">
        It may have closed or changed its address. Other kitchens near you are still cooking.
      </p>
      <ButtonLink href="/" className="mt-6">
        Find restaurants
      </ButtonLink>
    </>
  );
}

function Restaurant({ restaurant }: { restaurant: PublicRestaurant }) {
  const { name, description, coverImageId, cuisines, rating, isPureVeg, branchId } = restaurant;
  const plate = <Plate cuisines={cuisines} className="aspect-[8/5] w-full" />;
  const branch = restaurant.branches.find(({ id }) => id === branchId);
  return (
    <>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 md:grid-cols-[1fr_minmax(0,24rem)] md:gap-12">
        <div className="md:order-last">
          {coverImageId ? (
            <Photo id={coverImageId} alt="" className="aspect-[8/5] w-full" fallback={plate} />
          ) : (
            plate
          )}
        </div>
        <div>
          <div className="flex items-start justify-between gap-4">
            <h1 className="display-type min-w-0 text-[clamp(2.25rem,6vw,3.75rem)] break-words">
              {name}
            </h1>
            <FavouriteButton restaurant={restaurant} />
          </div>
          <p className="mt-3 text-lg">{cuisineNames(restaurant)}</p>
          {description && <p className="mt-2 max-w-xl text-muted-foreground">{description}</p>}
          <p className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2">
            <a href="#reviews" className="rounded-sm underline underline-offset-4">
              <RatingText rating={rating} />
            </a>
            {isPureVeg && (
              <span className="inline-flex items-center gap-1.5">
                <FoodMark type="veg" />
                Pure veg
              </span>
            )}
          </p>
          <DeliveryLine restaurant={restaurant} />
          {branch && <OpeningLine branch={branch} />}
        </div>
      </div>
      <Menu restaurant={restaurant} />
      <Reviews restaurant={restaurant} />
      {branch && <About restaurant={restaurant} branch={branch} />}
      <CartBar restaurantId={restaurant.id} />
    </>
  );
}

function DeliveryLine({
  restaurant: { delivers, distanceMeters },
}: {
  restaurant: PublicRestaurant;
}) {
  const { location } = useChosenLocation();
  const [choosing, setChoosing] = useState(false);
  return (
    <p className="mt-4 flex min-h-11 flex-wrap items-center gap-x-4">
      {location && delivers !== null && distanceMeters !== null ? (
        <span className={delivers ? undefined : 'font-semibold text-destructive'}>
          {delivers ? 'Delivers' : 'Doesn’t deliver'} to {location.label},{' '}
          {formatDistance(distanceMeters)}
        </span>
      ) : (
        <Button variant="link" onClick={() => setChoosing(true)}>
          Check if it delivers to you
        </Button>
      )}
      {choosing && <LocationDialog onClose={() => setChoosing(false)} />}
    </p>
  );
}

function OpeningLine({ branch: { isOpen, hours, holidays } }: { branch: PublicBranch }) {
  const [now] = useState(() => new Date());
  if (isOpen) {
    return (
      <p>
        <StatusTag tone="good">Open now</StatusTag>
      </p>
    );
  }
  const next = nextOpening(hours, holidays, now);
  const when =
    next &&
    `${next.inDays === 0 ? '' : next.inDays === 1 ? 'tomorrow ' : `on ${DAYS[next.day]} `}at ${formatMinutes(next.opensAt)}`;
  return (
    <p className="flex flex-wrap items-center gap-3">
      <StatusTag tone="neutral">Closed now</StatusTag>
      {/* Within its hours but not open means the kitchen has paused. */}
      {isOpenAt(hours, holidays, now)
        ? 'The kitchen has paused orders for now.'
        : when && `Opens ${when}`}
    </p>
  );
}

function About({ restaurant, branch }: { restaurant: PublicRestaurant; branch: PublicBranch }) {
  return (
    <section aria-labelledby="about" className="mt-14 border-t border-border pt-7">
      <h2 id="about" className="text-2xl font-bold">
        About this kitchen
      </h2>
      <div className="mt-4 grid gap-8 md:grid-cols-2">
        <div>
          <p className="font-semibold">{branch.name}</p>
          <p>
            {branch.addressLine}, {branch.city}, {branch.state} {branch.pincode}
          </p>
          <p className="mt-2">
            <a
              href={`tel:${branch.phone}`}
              className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4"
            >
              Call {branch.phone}
            </a>
          </p>
          <p className="text-muted-foreground">FSSAI licence {restaurant.fssaiNumber}</p>
        </div>
        <dl className="grid max-w-sm grid-cols-[auto_1fr] gap-x-8 gap-y-1">
          {[1, 2, 3, 4, 5, 6, 0].map((day) => {
            const periods = branch.hours.filter((h) => h.day === day);
            return (
              <div key={day} className="col-span-2 grid grid-cols-subgrid">
                <dt>{DAYS[day]}</dt>
                <dd className="tabular-nums">
                  {periods.length === 0
                    ? 'Closed'
                    : periods
                        .map((h) =>
                          h.opensAt === 0 && h.closesAt === 1440
                            ? 'All day'
                            : `${formatMinutes(h.opensAt)} to ${formatMinutes(h.closesAt)}`,
                        )
                        .join(', ')}
                </dd>
              </div>
            );
          })}
        </dl>
      </div>
    </section>
  );
}
