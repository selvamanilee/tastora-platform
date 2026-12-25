import { ApiProvider } from '@tastora/api-client/react';
import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'Tastora', template: '%s | Tastora' },
  description: 'Order food from restaurants near you.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-IN">
      <body>
        <ApiProvider
          app="customer"
          baseUrl={process.env.NEXT_PUBLIC_API_URL!}
          liveUrl={process.env.NEXT_PUBLIC_LIVE_URL!}
        >
          {children}
        </ApiProvider>
      </body>
    </html>
  );
}
