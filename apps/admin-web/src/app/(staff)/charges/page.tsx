import { RequireAuth } from '@tastora/ui';
import type { Metadata } from 'next';
import { CashForm } from '@/components/cash-form';
import { ChargesForm } from '@/components/charges-form';
import { DeliveryPayForm } from '@/components/delivery-pay-form';

export const metadata: Metadata = { title: 'Charges' };

export default function ChargesPage() {
  return (
    <RequireAuth permission="charges:manage">
      <h1 className="display-type mb-8 text-4xl">Charges</h1>
      <ChargesForm />
      <h2 className="display-type mt-14 mb-6 text-3xl">Cash on delivery</h2>
      <CashForm />
      <h2 className="display-type mt-14 mb-6 text-3xl">Pay for delivery partners</h2>
      <DeliveryPayForm />
    </RequireAuth>
  );
}
