'use client';

import { useAction, useAuth, useFavourite } from '@tastora/api-client/react';
import type { PublicRestaurantSummary } from '@tastora/types';
import { cn } from '@tastora/ui';
import { usePathname, useRouter } from 'next/navigation';
import { useChosenLocation } from '@/lib/location';
import { Heart } from './icons';

export function FavouriteButton({
  restaurant,
  className,
}: {
  restaurant: PublicRestaurantSummary;
  className?: string;
}) {
  const auth = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const { point } = useChosenLocation();
  const { isFavourite, isKnown, toggle } = useFavourite(restaurant, point);
  const { run, error } = useAction();
  const signedOut = auth.status === 'signed-out';

  return (
    <span className={cn('inline-flex flex-col items-end', className)}>
      <button
        type="button"
        aria-pressed={isFavourite}
        aria-label={`Favourite: ${restaurant.name}`}
        disabled={!signedOut && !isKnown}
        onClick={() => {
          if (signedOut) router.push(`/sign-in?next=${encodeURIComponent(pathname)}`);
          else void run(toggle);
        }}
        className={cn(
          'grid size-11 place-items-center rounded-full bg-white',
          isFavourite ? 'text-kokum' : 'text-leaf-deep',
        )}
      >
        <Heart filled={isFavourite} />
      </button>
      {error && (
        <span role="alert" className="mt-1 rounded-sm bg-white px-2 font-semibold text-destructive">
          {error}
        </span>
      )}
    </span>
  );
}
