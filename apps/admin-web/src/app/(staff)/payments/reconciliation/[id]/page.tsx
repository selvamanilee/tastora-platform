import { ButtonLink, RequireAuth } from '@tastora/ui';
import type { Metadata } from 'next';
import { ReconciliationReport } from '@/components/reconciliation-report';

export const metadata: Metadata = { title: 'Reconciliation report' };

export default async function ReportPage({ params }: PageProps<'/payments/reconciliation/[id]'>) {
  return (
    <RequireAuth permission="payments:read">
      <ButtonLink variant="link" href="/payments/reconciliation" className="-mt-4 mb-2">
        All reports
      </ButtonLink>
      <ReconciliationReport id={(await params).id} />
    </RequireAuth>
  );
}
