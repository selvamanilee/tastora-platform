import { PageTitle, RequireAuth } from '@tastora/ui';
import type { Metadata } from 'next';
import { CommissionRates } from '@/components/commission-rates';

export const metadata: Metadata = { title: 'Commission rates' };

export default function CommissionRatesPage() {
  return (
    <RequireAuth permission="charges:manage">
      <PageTitle>Commission rates</PageTitle>
      <CommissionRates />
    </RequireAuth>
  );
}
