'use client';

import { useAuth } from '@tastora/api-client/react';
import { AccountLink, AppNav, RequireAuth, Wordmark } from '@tastora/ui';
import { useRouter } from 'next/navigation';
import { type ReactNode, useEffect } from 'react';

const LINKS = [
  { href: '/', label: 'Overview' },
  { href: '/menu', label: 'Menu' },
  { href: '/branches', label: 'Branches' },
  { href: '/details', label: 'Details' },
].map((link) => ({ ...link, permission: 'restaurant:manage' as const }));

/** The frame around every page for a signed-in person. */
export function PortalShell({ children }: { children: ReactNode }) {
  return (
    <>
      <header className="bg-leaf px-5 pt-5 text-white sm:px-10">
        <div className="mx-auto max-w-6xl">
          <div className="flex items-center justify-between gap-4">
            <Wordmark product="Partner" />
            <AccountLink />
          </div>
          <AppNav links={LINKS} />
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

/** Sends someone who has no restaurant yet to the page where they register one. */
export function RequireRestaurant({ children }: { children: ReactNode }) {
  const auth = useAuth();
  const router = useRouter();
  const allowed =
    auth.status === 'signed-in' && auth.user.permissions.includes('restaurant:manage');
  const redirect = auth.status === 'signed-in' && !allowed;

  useEffect(() => {
    if (redirect) router.replace('/');
  }, [redirect, router]);

  return allowed ? children : null;
}
