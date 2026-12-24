import { PageTitle, RequireAuth } from '@tastora/ui';
import type { Metadata } from 'next';
import { Suspense } from 'react';
import { OrderTable } from '@/components/order-table';

export const metadata: Metadata = { title: 'Orders' };

export default function OrdersPage() {
  return (
    <RequireAuth permission="orders:read">
      <PageTitle>Orders</PageTitle>
      <Suspense>
        <OrderTable />
      </Suspense>
    </RequireAuth>
  );
}
