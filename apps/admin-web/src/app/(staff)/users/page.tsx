import { RequireAuth } from '@tastora/ui';
import type { Metadata } from 'next';
import { UserTable } from '@/components/user-table';

export const metadata: Metadata = { title: 'Users' };

export default function UsersPage() {
  return (
    <RequireAuth permission="users:read">
      <h1 className="display-type mb-8 text-4xl">Users</h1>
      <UserTable />
    </RequireAuth>
  );
}
