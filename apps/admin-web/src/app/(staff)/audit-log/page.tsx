import { PageTitle, RequireAuth } from '@tastora/ui';
import type { Metadata } from 'next';
import { AuditTable } from '@/components/audit-table';

export const metadata: Metadata = { title: 'Audit log' };

export default function AuditLogPage() {
  return (
    <RequireAuth permission="audit:read">
      <PageTitle>Audit log</PageTitle>
      <AuditTable />
    </RequireAuth>
  );
}
