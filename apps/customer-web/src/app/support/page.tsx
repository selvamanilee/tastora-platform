import { RequireAuth, SupportPage } from '@tastora/ui';
import type { Metadata } from 'next';
import { Suspense } from 'react';
import { PageBody } from '@/components/page-body';
import { SiteHeader } from '@/components/site-header';

export const metadata: Metadata = { title: 'Help' };

export default function HelpPage() {
  return (
    <>
      <SiteHeader />
      <PageBody>
        <RequireAuth>
          <Suspense>
            <SupportPage />
          </Suspense>
        </RequireAuth>
      </PageBody>
    </>
  );
}
