import { RequireAuth } from '@tastora/ui';
import type { Metadata } from 'next';
import { OrderView } from '@/components/order-page';
import { PageBody } from '@/components/page-body';
import { SiteHeader } from '@/components/site-header';

export const metadata: Metadata = { title: 'Your order' };

export default async function OrderPage({ params }: PageProps<'/orders/[id]'>) {
  const { id } = await params;
  return (
    <>
      <SiteHeader />
      <PageBody>
        <RequireAuth>
          <OrderView id={id} />
        </RequireAuth>
      </PageBody>
    </>
  );
}
