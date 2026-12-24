import { SupportPage } from '@tastora/ui';
import type { Metadata } from 'next';
import { Suspense } from 'react';

export const metadata: Metadata = { title: 'Help' };

export default function HelpPage() {
  return (
    <Suspense>
      <SupportPage />
    </Suspense>
  );
}
