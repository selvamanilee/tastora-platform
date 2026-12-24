import { ButtonLink, RequireAuth } from '@tastora/ui';
import type { Metadata } from 'next';
import { DeliveryPartnerReview } from '@/components/delivery-partner-review';

export const metadata: Metadata = { title: 'Delivery partner' };

export default async function DeliveryPartnerPage({
  params,
}: PageProps<'/delivery-partners/[id]'>) {
  return (
    <RequireAuth permission="delivery-partners:read">
      <ButtonLink variant="link" href="/delivery-partners" className="-mt-4 mb-2">
        All delivery partners
      </ButtonLink>
      <DeliveryPartnerReview id={(await params).id} />
    </RequireAuth>
  );
}
