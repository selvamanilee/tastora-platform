'use client';

import { useAuth } from '@tastora/api-client/react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type ReactNode, useEffect, useState } from 'react';
import { Wordmark } from '../components/wordmark';
import { cn } from '../lib';
import { type Tone, TONES } from '../tones';
import { NameForm } from './name-form';
import { nextPath } from './next-path';

/** The frame around signing in and registering. Leaves once the person is signed in. */
export function AuthPage({
  tone,
  product,
  title,
  children,
}: {
  tone: Tone;
  product?: string;
  title: string;
  children: ReactNode;
}) {
  const auth = useAuth();
  const router = useRouter();
  const [nameSkipped, setNameSkipped] = useState(false);

  const signedIn = auth.status === 'signed-in';
  // People who sign up by phone have no name yet.
  const askName = signedIn && !auth.user.name && !nameSkipped;
  const done = signedIn && !askName;

  useEffect(() => {
    if (done) router.replace(nextPath());
  }, [done, router]);

  return (
    <div className="grid min-h-svh grid-cols-[minmax(0,1fr)] grid-rows-[auto_1fr] lg:grid-cols-[2fr_3fr] lg:grid-rows-1">
      <header className={cn('px-5 py-6 sm:px-10', TONES[tone])}>
        <Link href="/" className="inline-block rounded-sm">
          <Wordmark product={product} />
        </Link>
      </header>
      <main className="px-5 py-10 sm:px-10 lg:grid lg:content-center">
        <div className="mx-auto w-full max-w-md">
          <h1 className="display-type text-4xl">{askName ? 'What’s your name?' : title}</h1>
          <div className="mt-8">
            {askName ? (
              <NameForm submitLabel="Save name" onSkip={() => setNameSkipped(true)} />
            ) : done ? (
              <p role="status">You’re signed in. Taking you there now.</p>
            ) : (
              children
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
