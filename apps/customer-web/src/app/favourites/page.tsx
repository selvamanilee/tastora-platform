import { RequireAuth } from '@tastora/ui';
import type { Metadata } from 'next';
import { Favourites } from '@/components/favourites';
import { PageBody } from '@/components/page-body';
import { SiteHeader } from '@/components/site-header';

export const metadata: Metadata = { title: 'Favourites' };

export default function FavouritesPage() {
  return (
    <>
      <SiteHeader />
      <PageBody>
        <h1 className="display-type mb-7 text-[clamp(1.875rem,4.5vw,2.75rem)]">Favourites</h1>
        <RequireAuth>
          <Favourites />
        </RequireAuth>
      </PageBody>
    </>
  );
}
