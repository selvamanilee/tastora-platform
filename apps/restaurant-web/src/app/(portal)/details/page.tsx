import type { Metadata } from 'next';
import { RestaurantDetails } from '@/components/restaurant-details';

export const metadata: Metadata = { title: 'Details' };

export default function DetailsPage() {
  return <RestaurantDetails />;
}
