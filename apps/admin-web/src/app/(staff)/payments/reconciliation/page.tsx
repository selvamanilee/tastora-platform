import { RequireAuth } from '@tastora/ui';
import type { Metadata } from 'next';
import { PaymentsNav } from '@/components/payments-nav';
import { ReconciliationList } from '@/components/reconciliation-list';

export const metadata: Metadata = { title: 'Reconciliation' };

export default function ReconciliationPage() {
  return (
    <RequireAuth permission="payments:read">
      <PaymentsNav current="/payments/reconciliation" />
      <ReconciliationList />
    </RequireAuth>
  );
}
