'use client';

import { useAuth } from '@tastora/api-client/react';
import type { Permission } from '@tastora/types';
import { usePathname, useRouter } from 'next/navigation';
import { type ReactNode, useEffect } from 'react';
import { Button } from '../components/button';
import { ProblemNotice } from '../components/problem-notice';
import { Skeleton } from '../components/skeleton';

/**
 * Shows its content only to a signed-in person, and sends others to sign in. This is for
 * convenience: the API itself protects the data.
 */
export function RequireAuth({
  permission,
  children,
}: {
  /** One, or a list of which any will do. */
  permission?: Permission | readonly Permission[];
  children: ReactNode;
}) {
  const auth = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const signedOut = auth.status === 'signed-out';

  useEffect(() => {
    if (signedOut) router.replace(`/sign-in?next=${encodeURIComponent(pathname)}`);
  }, [signedOut, router, pathname]);

  if (auth.status === 'unknown') {
    return (
      <ProblemNotice message={auth.message}>
        <Button onClick={auth.retry}>Try again</Button>
      </ProblemNotice>
    );
  }
  if (auth.status !== 'signed-in') {
    return (
      <div role="status" className="space-y-4">
        <span className="sr-only">Loading</span>
        <Skeleton className="h-9 w-56" />
        <Skeleton className="h-28 w-full max-w-xl" />
      </div>
    );
  }
  const allowed =
    permission === undefined || typeof permission === 'string' ? [permission] : permission;
  if (!allowed.some((p) => !p || auth.user.permissions.includes(p))) {
    return (
      <ProblemNotice message="Your account doesn’t have access to this page.">
        <p>Ask an administrator if you need it for your work.</p>
      </ProblemNotice>
    );
  }
  return children;
}
