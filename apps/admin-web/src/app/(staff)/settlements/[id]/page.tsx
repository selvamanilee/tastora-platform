import { BackLink, RequireAuth } from '@tastora/ui';
import type { Metadata } from 'next';
import { SettlementDetails } from '@/components/settlement-details';

export const metadata: Metadata = { title: 'Settlement' };

export default async function SettlementPage({ params }: PageProps<'/settlements/[id]'>) {
  return (
    <RequireAuth permission="settlements:read">
      <BackLink href="/settlements">All settlements</BackLink>
      <SettlementDetails id={(await params).id} />
    </RequireAuth>
  );
}
