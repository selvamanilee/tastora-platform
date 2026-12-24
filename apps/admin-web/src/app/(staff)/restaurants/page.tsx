import { RequireAuth } from '@tastora/ui';
import type { Metadata } from 'next';
import { RestaurantTable } from '@/components/restaurant-table';

export const metadata: Metadata = { title: 'Restaurants' };

export default function RestaurantsPage() {
  return (
    <RequireAuth permission="restaurants:read">
      <h1 className="display-type mb-8 text-4xl">Restaurants</h1>
      <RestaurantTable />
    </RequireAuth>
  );
}
