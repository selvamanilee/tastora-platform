import { PageTitle, RequireAuth } from '@tastora/ui';
import type { Metadata } from 'next';
import { CommissionTable } from '@/components/commission-table';

export const metadata: Metadata = { title: 'Commission' };

export default function CommissionPage() {
  return (
    <RequireAuth permission="settlements:read">
      <PageTitle>Commission</PageTitle>
      <CommissionTable />
    </RequireAuth>
  );
}
