import { PageTitle, RequireAuth } from '@tastora/ui';
import type { Metadata } from 'next';
import { Finance } from '@/components/finance';

export const metadata: Metadata = { title: 'Money report' };

export default function FinancePage() {
  return (
    <RequireAuth permission="reports:read">
      <PageTitle>Money report</PageTitle>
      <Finance />
    </RequireAuth>
  );
}
