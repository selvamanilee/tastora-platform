import { RequireAuth } from '@tastora/ui';
import type { Metadata } from 'next';
import { DeliveryPartnerTable } from '@/components/delivery-partner-table';

export const metadata: Metadata = { title: 'Delivery partners' };

export default function DeliveryPartnersPage() {
  return (
    <RequireAuth permission="delivery-partners:read">
      <h1 className="display-type mb-8 text-4xl">Delivery partners</h1>
      <DeliveryPartnerTable />
    </RequireAuth>
  );
}
