'use client';

import { useAuth, useDeliveryJob, useDeliveryProfile } from '@tastora/api-client/react';
import { AccountLink, AppNav, RequireAuth, Wordmark } from '@tastora/ui';
import { useRouter } from 'next/navigation';
import { type ReactNode, useEffect } from 'react';
import { LocationProvider } from './location';

const LINKS = [
  { href: '/', label: 'Work' },
  { href: '/earnings', label: 'Earnings' },
  { href: '/details', label: 'Details' },
  { href: '/support', label: 'Help' },
].map((link) => ({ ...link, permission: 'delivery:work' as const }));

/** The frame around every page for a signed-in person. Being online works on all of them. */
export function PortalShell({ children }: { children: ReactNode }) {
  const auth = useAuth();
  const isPartner = auth.status === 'signed-in' && auth.user.permissions.includes('delivery:work');
  const { data: profile } = useDeliveryProfile(isPartner);
  const canWork = profile?.status === 'approved' || profile?.status === 'suspended';
  const { data: current } = useDeliveryJob(canWork);
  const job = current?.job;
  const hasOffer = job?.status === 'offered';
  useOfferAlert(hasOffer ? job.id : undefined);

  return (
    <LocationProvider isWanted={!!profile?.isOnline || (!!job && !hasOffer)}>
      <header className="bg-kokum px-5 pt-5 text-white sm:px-10">
        <div className="mx-auto max-w-3xl">
          <div className="flex items-center justify-between gap-4">
            <Wordmark product="Delivery" />
            <AccountLink />
          </div>
          {canWork ? (
            <AppNav
              links={LINKS.map((link) =>
                link.href === '/' && hasOffer ? { ...link, count: 1 } : link,
              )}
            />
          ) : (
            <div className="h-5" />
          )}
        </div>
      </header>
      <main className="px-5 py-8 sm:px-10">
        <div className="mx-auto max-w-3xl">
          <RequireAuth>{children}</RequireAuth>
        </div>
      </main>
    </LocationProvider>
  );
}

/** Offers last less than a minute, so a phone buzzes and a tab in the background says so. */
function useOfferAlert(offerId: string | undefined): void {
  useEffect(() => {
    if (!offerId) return;
    // Missing on iPhones.
    navigator.vibrate?.([200, 100, 200, 100, 400]);
    const title = document.title;
    document.title = `New offer! ${title}`;
    return () => {
      document.title = title;
    };
  }, [offerId]);
}

/** Sends someone who has not applied yet to the page where they do. */
export function RequirePartner({ children }: { children: ReactNode }) {
  const auth = useAuth();
  const router = useRouter();
  const allowed = auth.status === 'signed-in' && auth.user.permissions.includes('delivery:work');
  const redirect = auth.status === 'signed-in' && !allowed;

  useEffect(() => {
    if (redirect) router.replace('/');
  }, [redirect, router]);

  return allowed ? children : null;
}
