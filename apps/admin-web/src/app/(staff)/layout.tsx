import { AccountLink, RequireAuth, Wordmark } from '@tastora/ui';
import type { ReactNode } from 'react';
import { SideNav } from '@/components/side-nav';

/** Every page in this group needs a signed-in member of staff. */
export default function StaffLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <header className="flex items-center justify-between gap-4 bg-steel px-5 py-3 sm:px-10">
        <Wordmark product="Admin" />
        <AccountLink />
      </header>
      <div className="lg:flex lg:min-h-[calc(100vh-4.5rem)]">
        <SideNav />
        <main className="min-w-0 flex-1 px-5 py-8 sm:px-10 lg:py-10">
          <div className="max-w-6xl">
            <RequireAuth>{children}</RequireAuth>
          </div>
        </main>
      </div>
    </>
  );
}
