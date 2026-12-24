import { ButtonLink, RequireAuth } from '@tastora/ui';
import type { Metadata } from 'next';
import { PaymentDetails } from '@/components/payment-details';

export const metadata: Metadata = { title: 'Payment' };

export default async function PaymentPage({ params }: PageProps<'/payments/[id]'>) {
  return (
    <RequireAuth permission="payments:read">
      <ButtonLink variant="link" href="/payments" className="-mt-4 mb-2">
        All payments
      </ButtonLink>
      <PaymentDetails id={(await params).id} />
    </RequireAuth>
  );
}
