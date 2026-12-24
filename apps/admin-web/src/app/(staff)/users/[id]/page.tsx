import { BackLink, RequireAuth } from '@tastora/ui';
import type { Metadata } from 'next';
import { UserDetails } from '@/components/user-details';

export const metadata: Metadata = { title: 'User' };

export default async function UserPage({ params }: PageProps<'/users/[id]'>) {
  return (
    <RequireAuth permission="users:read">
      <BackLink href="/users">All users</BackLink>
      <UserDetails id={(await params).id} />
    </RequireAuth>
  );
}
