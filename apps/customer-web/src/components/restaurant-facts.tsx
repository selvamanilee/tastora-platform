import type { PublicRestaurantSummary, Rating, Service } from '@tastora/types';
import { StatusTag } from '@tastora/ui';
import { formatDistance } from '@/lib/format';
import { Star } from './icons';

export function RatingText({ rating: { average, count } }: { rating: Rating }) {
  if (average === null) return <span className="text-muted-foreground">No reviews yet</span>;
  return (
    <span className="inline-flex items-center gap-1.5">
      <Star className="text-leaf" />
      <span className="font-semibold">
        <span className="sr-only">Rated </span>
        {average.toFixed(1)}
      </span>
      <span className="text-muted-foreground">
        from {count} {count === 1 ? 'review' : 'reviews'}
      </span>
    </span>
  );
}

/** Whether it can deliver here now, and how far it is. */
export function ServiceText({ isOpen, delivers, distanceMeters }: Service) {
  return (
    <>
      {delivers === false && <StatusTag tone="neutral">Doesn’t deliver to you</StatusTag>}
      {!isOpen && <StatusTag tone="neutral">Closed now</StatusTag>}
      {distanceMeters !== null && <span>{formatDistance(distanceMeters)}</span>}
    </>
  );
}

export const cuisineNames = ({ cuisines }: PublicRestaurantSummary) =>
  cuisines.map(({ name }) => name).join(', ');
