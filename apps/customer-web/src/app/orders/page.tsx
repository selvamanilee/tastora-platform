import { RequireAuth } from '@tastora/ui';
import type { Metadata } from 'next';
import { OrderList } from '@/components/order-list';
import { PageBody } from '@/components/page-body';
import { SiteHeader } from '@/components/site-header';

export const metadata: Metadata = { title: 'Your orders' };

export default function OrdersPage() {
  return (
    <>
      <SiteHeader />
      <PageBody>
        <h1 className="display-type mb-7 text-[clamp(1.875rem,4.5vw,2.75rem)]">Your orders</h1>
        <RequireAuth>
          <OrderList />
        </RequireAuth>
      </PageBody>
    </>
  );
}
