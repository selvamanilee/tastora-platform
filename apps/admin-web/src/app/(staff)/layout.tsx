import { AccountLink, RequireAuth, Wordmark } from '@tastora/ui';
import type { ReactNode } from 'react';
import { StaffNav } from '@/components/staff-nav';

/** Every page in this group needs a signed-in member of staff. */
export default function StaffLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <header className="bg-steel px-5 pt-5 sm:px-10">
        <div className="mx-auto max-w-6xl">
          <div className="flex items-center justify-between gap-4">
            <Wordmark product="Admin" />
            <AccountLink />
          </div>
          <StaffNav />
        </div>
      </header>
      <main className="px-5 py-10 sm:px-10">
        <div className="mx-auto max-w-6xl">
          <RequireAuth>{children}</RequireAuth>
        </div>
      </main>
    </>
  );
}
