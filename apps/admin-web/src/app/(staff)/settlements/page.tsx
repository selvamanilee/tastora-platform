import { ButtonLink, PageTitle, RequireAuth } from '@tastora/ui';
import type { Metadata } from 'next';
import { Suspense } from 'react';
import { SettlementTable } from '@/components/settlement-table';

export const metadata: Metadata = { title: 'Settlements' };

export default function SettlementsPage() {
  return (
    <RequireAuth permission="settlements:read">
      <PageTitle action={<ButtonLink href="/settlements/due">See what’s owed</ButtonLink>}>
        Settlements
      </PageTitle>
      <Suspense>
        <SettlementTable />
      </Suspense>
    </RequireAuth>
  );
}
