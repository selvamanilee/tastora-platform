import { PageTitle, RequireAuth } from '@tastora/ui';
import type { Metadata } from 'next';
import { BranchTable } from '@/components/branch-table';

export const metadata: Metadata = { title: 'Branches' };

export default function BranchesPage() {
  return (
    <RequireAuth permission="restaurants:read">
      <PageTitle>Branches</PageTitle>
      <BranchTable />
    </RequireAuth>
  );
}
