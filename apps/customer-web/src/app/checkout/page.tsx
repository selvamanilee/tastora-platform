import { RequireAuth } from '@tastora/ui';
import type { Metadata } from 'next';
import { Checkout } from '@/components/checkout-page';
import { PageBody } from '@/components/page-body';
import { SiteHeader } from '@/components/site-header';

export const metadata: Metadata = { title: 'Checkout' };

export default function CheckoutPage() {
  return (
    <>
      <SiteHeader />
      <PageBody>
        <h1 className="display-type mb-7 text-[clamp(1.875rem,4.5vw,2.75rem)]">Checkout</h1>
        <RequireAuth>
          <Checkout />
        </RequireAuth>
      </PageBody>
    </>
  );
}
