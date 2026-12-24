import { BackLink, RequireAuth } from '@tastora/ui';
import type { Metadata } from 'next';
import { TicketDetails } from '@/components/ticket-details';

export const metadata: Metadata = { title: 'Question' };

export default async function QuestionPage({ params }: PageProps<'/support/[id]'>) {
  return (
    <RequireAuth permission="support:work">
      <BackLink href="/support">All questions</BackLink>
      <TicketDetails id={(await params).id} />
    </RequireAuth>
  );
}
