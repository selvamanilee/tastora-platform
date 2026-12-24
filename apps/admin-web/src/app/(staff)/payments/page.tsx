import { RequireAuth } from '@tastora/ui';
import type { Metadata } from 'next';
import { PaymentsNav } from '@/components/payments-nav';
import { PaymentTable } from '@/components/payment-table';

export const metadata: Metadata = { title: 'Payments' };

export default function PaymentsPage() {
  return (
    <RequireAuth permission="payments:read">
      <PaymentsNav current="/payments" />
      <PaymentTable />
    </RequireAuth>
  );
}
