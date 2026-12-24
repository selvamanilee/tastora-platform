import { TicketPage } from '@tastora/ui';
import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Your question' };

export default async function QuestionPage({ params }: PageProps<'/support/[id]'>) {
  return <TicketPage id={(await params).id} />;
}
