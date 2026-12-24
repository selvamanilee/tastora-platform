import { PageTitle, RequireAuth } from '@tastora/ui';
import type { Metadata } from 'next';
import { PermissionForms } from '@/components/permission-form';

export const metadata: Metadata = { title: 'Permissions' };

export default function PermissionsPage() {
  return (
    <RequireAuth permission="permissions:manage">
      <PageTitle>Permissions</PageTitle>
      <PermissionForms />
    </RequireAuth>
  );
}
