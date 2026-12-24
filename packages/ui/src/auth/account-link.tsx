'use client';

import { useAuth } from '@tastora/api-client/react';
import { ButtonLink } from '../components/button';

/** “Sign in” for visitors, “Your account” for everyone else. */
export function AccountLink() {
  const auth = useAuth();
  // Reserves the space, so the header does not jump once the session is known.
  if (auth.status === 'loading') return <span className="min-h-11" />;
  return auth.status === 'signed-out' ? (
    <ButtonLink variant="link" href="/sign-in">
      Sign in
    </ButtonLink>
  ) : (
    <ButtonLink variant="link" href="/account">
      Your account
    </ButtonLink>
  );
}
