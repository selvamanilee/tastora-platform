import { PageTitle, RequireAuth } from '@tastora/ui';
import type { Metadata } from 'next';
import { SettlementsDue } from '@/components/settlements-due';

export const metadata: Metadata = { title: 'Settle with restaurants' };

export default function SettlementsDuePage() {
  return (
    <RequireAuth permission="settlements:manage">
      <PageTitle>Settle with restaurants</PageTitle>
      <SettlementsDue />
    </RequireAuth>
  );
}
