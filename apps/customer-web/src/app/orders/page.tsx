import { ButtonLink, RequireAuth } from '@tastora/ui';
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
        <div className="mb-7 flex flex-wrap items-center justify-between gap-x-8">
          <h1 className="display-type text-[clamp(1.875rem,4.5vw,2.75rem)]">Your orders</h1>
          <ButtonLink variant="link" href="/support">
            Help
          </ButtonLink>
        </div>
        <RequireAuth>
          <OrderList />
        </RequireAuth>
      </PageBody>
    </>
  );
}
