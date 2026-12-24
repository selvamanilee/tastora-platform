import { PageTitle, RequireAuth } from '@tastora/ui';
import type { Metadata } from 'next';
import { UserTable } from '@/components/user-table';

export const metadata: Metadata = { title: 'Users' };

export default function UsersPage() {
  return (
    <RequireAuth permission="users:read">
      <PageTitle>Users</PageTitle>
      <UserTable />
    </RequireAuth>
  );
}
