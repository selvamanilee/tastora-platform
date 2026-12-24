import { ApiProvider } from '@tastora/api-client/react';
import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import './globals.css';

export const metadata: Metadata = {
  title: 'Tastora Admin',
  description: 'Tastora platform operations.',
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-IN">
      <body>
        <ApiProvider baseUrl={process.env.NEXT_PUBLIC_API_URL!}>{children}</ApiProvider>
      </body>
    </html>
  );
}
