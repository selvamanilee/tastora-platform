import { PageTitle, RequireAuth } from '@tastora/ui';
import type { Metadata } from 'next';
import { TicketTable } from '@/components/ticket-table';

export const metadata: Metadata = { title: 'Support' };

export default function SupportPage() {
  return (
    <RequireAuth permission="support:work">
      <PageTitle>Support</PageTitle>
      <TicketTable />
    </RequireAuth>
  );
}
