'use client';

import { useCuisines, useRestaurants } from '@tastora/api-client/react';
import { RESTAURANT_SORTS, type RestaurantSort } from '@tastora/types';
import { AccountLink, Button, Skeleton, Wordmark } from '@tastora/ui';
import { useFilters } from '@/lib/filters';
import { useChosenLocation } from '@/lib/location';
import { CuisineThali } from './cuisine-thali';
import { CuisineTray } from './cuisine-tray';
import { FilterToggle, SortSelect } from './filter-controls';
import { GrowingList } from './growing-list';
import { LocationPicker } from './location-picker';
import { RestaurantGrid } from './restaurant-card';
import { PageBody } from './page-body';
import { SiteHeader } from './site-header';

const PAGE_SIZE = 18;
const GOOD_RATING = 4;

const SORT_LABELS: Record<RestaurantSort, string> = {
  nearest: 'Nearest first',
  rating: 'Highest rated first',
  price_low: 'Lowest prices first',
  price_high: 'Highest prices first',
};

export function Home() {
  const { location } = useChosenLocation();
  if (location === null) return <Welcome />;
  return (
    <>
      <SiteHeader />
      <PageBody>
        {location ? <Restaurants area={location.label} /> : <Skeleton className="h-28 w-full" />}
      </PageBody>
    </>
  );
}

function Welcome() {
  return (
    <div className="flex min-h-svh flex-col bg-turmeric">
      <header className="px-5 pt-5 sm:px-10">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4">
          <Wordmark />
          <AccountLink />
        </div>
      </header>
      <main className="flex flex-1 items-center overflow-hidden px-5 py-10 sm:px-10">
        <div className="mx-auto grid w-full max-w-6xl items-center gap-12 lg:grid-cols-[5fr_6fr]">
          <div>
            <h1 className="display-type text-[clamp(2.75rem,7.5vw,5rem)]">
              Dinner, from the kitchens near you.
            </h1>
            <p className="mt-6 max-w-md text-lg">
              Tell us where you are to see which restaurants deliver to you.
            </p>
            <div className="mt-6 max-w-md rounded-md bg-white p-5">
              <LocationPicker />
            </div>
          </div>
          <CuisineThali />
        </div>
      </main>
    </div>
  );
}

function Restaurants({ area }: { area: string }) {
  const { point } = useChosenLocation();
  const { data: cuisines } = useCuisines();
  const filters = useFilters<'cuisine' | 'open' | 'veg' | 'rated' | 'sort'>();
  const cuisine = filters.get('cuisine');
  const sort = filters.oneOf('sort', RESTAURANT_SORTS);
  const query = useRestaurants({
    ...point,
    cuisine,
    openNow: filters.isOn('open'),
    pureVeg: filters.isOn('veg'),
    minRating: filters.isOn('rated') ? GOOD_RATING : undefined,
    sort,
    pageSize: PAGE_SIZE,
  });
  const cuisineName = cuisines?.find(({ slug }) => slug === cuisine)?.name;
  const isFiltered =
    Boolean(cuisine) || filters.isOn('open') || filters.isOn('veg') || filters.isOn('rated');

  return (
    <>
      <CuisineTray selected={cuisine} onSelect={(slug) => filters.set({ cuisine: slug })} />
      <h1 className="display-type mt-5 text-[clamp(1.875rem,4.5vw,2.75rem)]">
        {cuisineName ? `${cuisineName} delivered to ${area}` : `Delivered to ${area}`}
      </h1>
      <div role="group" aria-label="Filters" className="mt-5 mb-8 flex flex-wrap gap-3">
        <SortSelect
          value={sort}
          labels={SORT_LABELS}
          onChange={(value) =>
            filters.set({ sort: value === RESTAURANT_SORTS[0] ? undefined : value })
          }
        />
        <FilterToggle on={filters.isOn('open')} onChange={(open) => filters.set({ open })}>
          Open now
        </FilterToggle>
        <FilterToggle on={filters.isOn('veg')} onChange={(veg) => filters.set({ veg })}>
          Pure veg
        </FilterToggle>
        <FilterToggle on={filters.isOn('rated')} onChange={(rated) => filters.set({ rated })}>
          Rated 4 or more
        </FilterToggle>
      </div>
      <GrowingList
        query={query}
        loadingLabel="Loading restaurants"
        empty={
          isFiltered ? (
            <div>
              <p className="text-lg">No restaurants match these filters.</p>
              <Button
                variant="outline"
                className="mt-4"
                onClick={() =>
                  filters.set({
                    cuisine: undefined,
                    open: undefined,
                    veg: undefined,
                    rated: undefined,
                  })
                }
              >
                Clear filters
              </Button>
            </div>
          ) : (
            <p className="max-w-xl text-lg">
              No restaurants deliver to {area} yet. If you’ve chosen another area by mistake, change
              it at the top of the page.
            </p>
          )
        }
      >
        {(restaurants, total) => (
          <>
            <p role="status" className="mb-5 text-muted-foreground">
              {total} {total === 1 ? 'restaurant' : 'restaurants'}
            </p>
            <RestaurantGrid restaurants={restaurants} />
          </>
        )}
      </GrowingList>
    </>
  );
}
