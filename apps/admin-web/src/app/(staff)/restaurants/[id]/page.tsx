import { ButtonLink, RequireAuth } from '@tastora/ui';
import type { Metadata } from 'next';
import { RestaurantReview } from '@/components/restaurant-review';

export const metadata: Metadata = { title: 'Restaurant' };

export default async function RestaurantPage({ params }: PageProps<'/restaurants/[id]'>) {
  return (
    <RequireAuth permission="restaurants:read">
      <ButtonLink variant="link" href="/restaurants" className="-mt-4 mb-2">
        All restaurants
      </ButtonLink>
      <RestaurantReview id={(await params).id} />
    </RequireAuth>
  );
}
