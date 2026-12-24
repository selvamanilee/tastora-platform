import { formatPaise } from '@tastora/schemas';
import type { PublicRestaurantSummary } from '@tastora/types';
import { cn, FoodMark, Photo } from '@tastora/ui';
import Link from 'next/link';
import { FavouriteButton } from './favourite-button';
import { Plate } from './plate';
import { cuisineNames, RatingText, ServiceText } from './restaurant-facts';

/** A row on phones, a picture with text below it on wider screens. */
export function RestaurantCard({ restaurant }: { restaurant: PublicRestaurantSummary }) {
  const { name, slug, coverImageId, cuisines, rating, typicalPricePaise, isPureVeg, isOpen } =
    restaurant;
  const picture = cn(
    'size-28 shrink-0 sm:aspect-[8/5] sm:h-auto sm:w-full',
    !isOpen && 'opacity-60 grayscale',
  );
  const plate = <Plate cuisines={cuisines} className={picture} />;
  return (
    <li className="group relative flex gap-4 sm:block">
      {coverImageId ? (
        <Photo id={coverImageId} alt="" className={picture} fallback={plate} />
      ) : (
        plate
      )}
      <div className="min-w-0 flex-1 pr-11 sm:pt-3 sm:pr-0">
        <h3 className="text-xl leading-tight font-bold">
          {/* Stretched over the whole card. */}
          <Link
            href={`/restaurants/${slug}`}
            className="underline-offset-4 group-hover:underline after:absolute after:inset-0"
          >
            {name}
          </Link>
        </h3>
        <p className="truncate text-muted-foreground">{cuisineNames(restaurant)}</p>
        <p className="mt-1">
          <RatingText rating={rating} />
        </p>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1">
          <ServiceText {...restaurant} />
          {typicalPricePaise !== null && (
            <span>Dishes around {formatPaise(typicalPricePaise)}</span>
          )}
          {isPureVeg && (
            <span className="inline-flex items-center gap-1.5">
              <FoodMark type="veg" />
              Pure veg
            </span>
          )}
        </p>
      </div>
      <FavouriteButton
        restaurant={restaurant}
        className="absolute top-0 right-0 sm:top-2 sm:right-2"
      />
    </li>
  );
}

export function RestaurantGrid({ restaurants }: { restaurants: PublicRestaurantSummary[] }) {
  return (
    <ul className="grid gap-x-7 gap-y-7 sm:grid-cols-2 sm:gap-y-10 lg:grid-cols-3">
      {restaurants.map((restaurant) => (
        <RestaurantCard key={restaurant.id} restaurant={restaurant} />
      ))}
    </ul>
  );
}
