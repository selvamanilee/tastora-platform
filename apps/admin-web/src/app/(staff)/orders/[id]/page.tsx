import { BackLink, RequireAuth } from '@tastora/ui';
import type { Metadata } from 'next';
import { OrderDetails } from '@/components/order-details';

export const metadata: Metadata = { title: 'Order' };

export default async function OrderPage({ params }: PageProps<'/orders/[id]'>) {
  return (
    <RequireAuth permission="orders:read">
      <BackLink href="/orders">All orders</BackLink>
      <OrderDetails id={(await params).id} />
    </RequireAuth>
  );
}
