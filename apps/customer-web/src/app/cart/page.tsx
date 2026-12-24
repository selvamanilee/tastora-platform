import { RequireAuth } from '@tastora/ui';
import type { Metadata } from 'next';
import { CartContents } from '@/components/cart-page';
import { PageBody } from '@/components/page-body';
import { SiteHeader } from '@/components/site-header';

export const metadata: Metadata = { title: 'Your cart' };

export default function CartPage() {
  return (
    <>
      <SiteHeader />
      <PageBody>
        <h1 className="display-type mb-7 text-[clamp(1.875rem,4.5vw,2.75rem)]">Your cart</h1>
        <RequireAuth>
          <CartContents />
        </RequireAuth>
      </PageBody>
    </>
  );
}
