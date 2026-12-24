'use client';

import { useAuth, useRestaurantOrders } from '@tastora/api-client/react';
import { AccountLink, AppNav, RequireAuth, Wordmark } from '@tastora/ui';
import { useRouter } from 'next/navigation';
import { type ReactNode, useEffect } from 'react';
import { QUEUE } from './kitchen-board';

const LINKS = [
  { href: '/', label: 'Overview' },
  { href: '/orders', label: 'Orders' },
  { href: '/menu', label: 'Menu' },
  { href: '/branches', label: 'Branches' },
  { href: '/reports', label: 'Reports' },
  { href: '/settlements', label: 'Settlements' },
  { href: '/details', label: 'Details' },
  { href: '/support', label: 'Help' },
].map((link) => ({ ...link, permission: 'restaurant:manage' as const }));

/** New orders that wait for an answer, on every page of the portal. */
function useNewOrderCount(): number {
  const auth = useAuth();
  const canSee = auth.status === 'signed-in' && auth.user.permissions.includes('restaurant:manage');
  const { data } = useRestaurantOrders(QUEUE, canSee);
  const waiting = data?.items.filter(({ status }) => status === 'placed').length ?? 0;
  // Seen on the tab when the portal is behind another window.
  useEffect(() => {
    if (!waiting) return;
    const title = document.title;
    document.title = `(${waiting}) ${title}`;
    return () => {
      document.title = document.title.replace(/^\(\d+\) /, '');
    };
  });
  return waiting;
}

/** The frame around every page for a signed-in person. */
export function PortalShell({ children }: { children: ReactNode }) {
  const waiting = useNewOrderCount();
  const links = LINKS.map((link) => (link.href === '/orders' ? { ...link, count: waiting } : link));
  return (
    <>
      <header className="bg-leaf px-5 pt-5 text-white sm:px-10">
        <div className="mx-auto max-w-6xl">
          <div className="flex items-center justify-between gap-4">
            <Wordmark product="Partner" />
            <AccountLink />
          </div>
          <AppNav links={links} />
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
