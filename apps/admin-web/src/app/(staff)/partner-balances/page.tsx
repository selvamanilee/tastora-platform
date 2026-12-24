import { PageTitle, RequireAuth } from '@tastora/ui';
import type { Metadata } from 'next';
import { PartnerBalances } from '@/components/partner-balances';

export const metadata: Metadata = { title: 'Partner balances' };

export default function PartnerBalancesPage() {
  return (
    <RequireAuth permission="settlements:read">
      <PageTitle>Partner balances</PageTitle>
      <PartnerBalances />
    </RequireAuth>
  );
}
