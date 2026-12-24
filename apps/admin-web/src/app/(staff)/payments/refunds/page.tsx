import { RequireAuth } from '@tastora/ui';
import type { Metadata } from 'next';
import { PaymentsNav } from '@/components/payments-nav';
import { RefundTable } from '@/components/refund-table';

export const metadata: Metadata = { title: 'Refunds' };

export default function RefundsPage() {
  return (
    <RequireAuth permission="payments:read">
      <PaymentsNav current="/payments/refunds" />
      <RefundTable />
    </RequireAuth>
  );
}
