'use client';

import { useAuth } from '@tastora/api-client/react';
import { AccountLink } from '../auth/account-link';
import { cn } from '../lib';
import { type Tone, TONES } from '../tones';
import { ButtonLink } from './button';
import { SystemStatus } from './system-status';
import { Wordmark } from './wordmark';

/** Public front page of the partner and delivery portals. */
export function PortalPage({
  product,
  tone,
  headline,
  description,
  signedInMessage,
}: {
  product: string;
  tone: Tone;
  headline: string;
  description: string;
  /** For portals that have nothing to show a signed-in person yet. */
  signedInMessage?: string;
}) {
  const auth = useAuth();
  return (
    <>
      <header className={cn('px-5 pt-5 pb-14 sm:px-10 sm:pb-20', TONES[tone])}>
        <div className="mx-auto max-w-6xl">
          <div className="flex items-center justify-between gap-4">
            <Wordmark product={product} />
            <AccountLink />
          </div>
          <h1 className="display-type mt-16 max-w-3xl text-[clamp(2.5rem,7vw,4.75rem)] sm:mt-24">
            {headline}
          </h1>
          <p className="mt-6 max-w-xl text-lg">{description}</p>
          <div className="mt-8 min-h-11">
            {auth.status === 'signed-out' && (
              <ButtonLink href="/register" className="bg-white text-leaf-deep hover:bg-steel">
                Create an account
              </ButtonLink>
            )}
            {auth.status === 'signed-in' && signedInMessage && (
              <p className="max-w-xl text-lg font-semibold">{signedInMessage}</p>
            )}
          </div>
        </div>
      </header>
      <main className="px-5 py-12 sm:px-10 sm:py-16">
        <div className="mx-auto max-w-6xl">
          <SystemStatus />
        </div>
      </main>
    </>
  );
}
