import { RequireAuth, TicketPage } from '@tastora/ui';
import type { Metadata } from 'next';
import { PageBody } from '@/components/page-body';
import { SiteHeader } from '@/components/site-header';

export const metadata: Metadata = { title: 'Your question' };

export default async function QuestionPage({ params }: PageProps<'/support/[id]'>) {
  return (
    <>
      <SiteHeader />
      <PageBody>
        <RequireAuth>
          <TicketPage id={(await params).id} />
        </RequireAuth>
      </PageBody>
    </>
  );
}
