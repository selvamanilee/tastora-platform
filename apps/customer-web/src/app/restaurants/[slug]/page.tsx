import type { Metadata } from 'next';
import { Suspense } from 'react';
import { RestaurantPage } from '@/components/restaurant-page';

export const metadata: Metadata = { title: 'Restaurant' };

export default async function Page({ params }: PageProps<'/restaurants/[slug]'>) {
  const { slug } = await params;
  return (
    <Suspense>
      <RestaurantPage slug={decodeURIComponent(slug)} />
    </Suspense>
  );
}
