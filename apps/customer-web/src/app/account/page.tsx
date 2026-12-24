import { AccountPage } from '@tastora/ui';
import type { Metadata } from 'next';
import { SiteHeader } from '@/components/site-header';

export const metadata: Metadata = { title: 'Your account' };

export default function Page() {
  return (
    <>
      <SiteHeader />
      <AccountPage />
    </>
  );
}
