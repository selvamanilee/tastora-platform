import { RequireAuth } from '@tastora/ui';
import type { Metadata } from 'next';
import { CuisineList } from '@/components/cuisine-list';

export const metadata: Metadata = { title: 'Cuisines' };

export default function CuisinesPage() {
  return (
    <RequireAuth permission="cuisines:manage">
      <h1 className="display-type mb-8 text-4xl">Cuisines</h1>
      <CuisineList />
    </RequireAuth>
  );
}
