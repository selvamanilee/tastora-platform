'use client';

import { useFavourites } from '@tastora/api-client/react';
import { ButtonLink, QueryView } from '@tastora/ui';
import { useChosenLocation } from '@/lib/location';
import { RestaurantGrid } from './restaurant-card';

export function Favourites() {
  const { point } = useChosenLocation();
  const query = useFavourites(point);
  return (
    <QueryView query={query} loadingLabel="Loading your favourites">
      {(restaurants) =>
        restaurants.length > 0 ? (
          <RestaurantGrid restaurants={restaurants} />
        ) : (
          <div>
            <p className="max-w-xl text-lg">
              You have no favourites yet. Press the heart on a restaurant to keep it here.
            </p>
            <ButtonLink href="/" className="mt-5">
              Find restaurants
            </ButtonLink>
          </div>
        )
      }
    </QueryView>
  );
}
