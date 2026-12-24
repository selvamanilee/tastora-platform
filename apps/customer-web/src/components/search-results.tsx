'use client';

import { useDishes, useRestaurants } from '@tastora/api-client/react';
import { formatPaise, MIN_SEARCH_LENGTH } from '@tastora/schemas';
import { DISH_SORTS, type DishResult, type DishSort } from '@tastora/types';
import { cn, FoodMark, Photo } from '@tastora/ui';
import Link from 'next/link';
import { useFilters } from '@/lib/filters';
import { useTitle } from '@/lib/hooks';
import { useChosenLocation } from '@/lib/location';
import { FilterToggle, SortSelect } from './filter-controls';
import { GrowingList } from './growing-list';
import { PageBody } from './page-body';
import { RestaurantGrid } from './restaurant-card';
import { RatingText, ServiceText } from './restaurant-facts';
import { SiteHeader } from './site-header';

const PAGE_SIZE = 18;
const SHOWS = ['dishes', 'restaurants'] as const;

const SORT_LABELS: Record<DishSort, string> = {
  relevance: 'Best match first',
  price_low: 'Lowest price first',
  price_high: 'Highest price first',
};

export function SearchResults() {
  const filters = useFilters<'q' | 'show'>();
  const search = (filters.get('q') ?? '').trim().slice(0, 60);
  const show = filters.oneOf('show', SHOWS);
  const { location } = useChosenLocation();
  useTitle(search && `Search: ${search}`);

  return (
    <>
      <SiteHeader search={search} />
      <PageBody>
        {search.length < MIN_SEARCH_LENGTH ? (
          <h1 className="text-xl font-semibold">
            Type at least {MIN_SEARCH_LENGTH} letters to search for a dish or restaurant.
          </h1>
        ) : (
          <>
            <h1 className="display-type text-[clamp(1.875rem,4.5vw,2.75rem)] break-words">
              “{search}”{location && ` near ${location.label}`}
            </h1>
            <nav aria-label="Results" className="mt-4 mb-6 flex gap-7 border-b border-border">
              {SHOWS.map((name) => (
                <Link
                  key={name}
                  href={`/search?${new URLSearchParams({ q: search, show: name })}`}
                  replace
                  scroll={false}
                  aria-current={name === show ? 'page' : undefined}
                  className={cn(
                    'inline-flex min-h-12 items-center border-b-4 border-transparent font-semibold -outline-offset-3',
                    name === show && 'border-current',
                  )}
                >
                  {name === 'dishes' ? 'Dishes' : 'Restaurants'}
                </Link>
              ))}
            </nav>
            {/* Waits for the location, so that the first results are the right ones. */}
            {location !== undefined &&
              (show === 'dishes' ? <Dishes search={search} /> : <Restaurants search={search} />)}
          </>
        )}
      </PageBody>
    </>
  );
}

function Dishes({ search }: { search: string }) {
  const { point } = useChosenLocation();
  const filters = useFilters<'veg' | 'open' | 'sort'>();
  const sort = filters.oneOf('sort', DISH_SORTS);
  const query = useDishes({
    ...point,
    search,
    vegOnly: filters.isOn('veg'),
    openNow: filters.isOn('open'),
    sort,
    pageSize: PAGE_SIZE,
  });
  const isFiltered = filters.isOn('veg') || filters.isOn('open');
  return (
    <>
      <div role="group" aria-label="Filters" className="mb-6 flex flex-wrap gap-3">
        <SortSelect
          value={sort}
          labels={SORT_LABELS}
          onChange={(value) => filters.set({ sort: value === DISH_SORTS[0] ? undefined : value })}
        />
        <FilterToggle on={filters.isOn('veg')} onChange={(veg) => filters.set({ veg })}>
          Veg only
        </FilterToggle>
        <FilterToggle on={filters.isOn('open')} onChange={(open) => filters.set({ open })}>
          Open now
        </FilterToggle>
      </div>
      <GrowingList
        query={query}
        loadingLabel="Searching for dishes"
        empty={
          <p className="text-lg">
            {isFiltered
              ? 'No dishes match your search with these filters.'
              : 'No dishes match your search. Try a shorter word, or look under Restaurants.'}
          </p>
        }
      >
        {(dishes, total) => (
          <>
            <p role="status" className="text-muted-foreground">
              {total} {total === 1 ? 'dish' : 'dishes'}
            </p>
            <ul className="grid gap-x-12 lg:grid-cols-2">
              {dishes.map((dish) => (
                <DishRow key={dish.item.id} dish={dish} />
              ))}
            </ul>
          </>
        )}
      </GrowingList>
    </>
  );
}

function DishRow({ dish: { item, restaurant } }: { dish: DishResult }) {
  return (
    <li className="group relative flex justify-between gap-5 border-b border-border py-5">
      <div className="min-w-0">
        <h2 className="flex items-start gap-2 text-lg leading-snug font-bold">
          <span className="mt-1">
            <FoodMark type={item.foodType} />
          </span>
          <Link
            href={`/restaurants/${restaurant.slug}?dish=${item.id}`}
            className="underline-offset-4 group-hover:underline after:absolute after:inset-0"
          >
            {item.name}
          </Link>
        </h2>
        <p className="font-semibold">{formatPaise(item.pricePaise)}</p>
        <p className="mt-1">{restaurant.name}</p>
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <RatingText rating={restaurant.rating} />
          <ServiceText {...restaurant} />
        </p>
      </div>
      {item.imageId && <Photo id={item.imageId} alt="" className="size-24 shrink-0" />}
    </li>
  );
}

function Restaurants({ search }: { search: string }) {
  const { point } = useChosenLocation();
  const query = useRestaurants({
    ...point,
    search,
    openNow: false,
    pureVeg: false,
    sort: 'nearest',
    pageSize: PAGE_SIZE,
  });
  return (
    <GrowingList
      query={query}
      loadingLabel="Searching for restaurants"
      empty={
        <p className="text-lg">
          No restaurants match your search. Try a shorter word, or look under Dishes.
        </p>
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
  );
}
