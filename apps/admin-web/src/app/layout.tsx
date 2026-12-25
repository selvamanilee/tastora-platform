import { ApiProvider } from '@tastora/api-client/react';
import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'Tastora Admin', template: '%s | Tastora Admin' },
  description: 'Tastora platform operations.',
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-IN">
      <body>
        <ApiProvider
          app="admin"
          baseUrl={process.env.NEXT_PUBLIC_API_URL!}
          liveUrl={process.env.NEXT_PUBLIC_LIVE_URL!}
        >
          {children}
        </ApiProvider>
      </body>
    </html>
  );
}
