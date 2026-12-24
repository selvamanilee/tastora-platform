import { AccountPage, Wordmark } from '@tastora/ui';
import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = { title: 'Your account' };

export default function Page() {
  return (
    <>
      <header className="bg-steel px-5 py-5 sm:px-10">
        <Link href="/" className="inline-block rounded-sm">
          <Wordmark product="Admin" />
        </Link>
      </header>
      <AccountPage />
    </>
  );
}
