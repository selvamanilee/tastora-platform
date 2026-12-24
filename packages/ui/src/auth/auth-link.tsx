'use client';

import { type ReactNode, useSyncExternalStore } from 'react';
import { ButtonLink } from '../components/button';

const never = () => () => {};

/** Between signing in and registering. Keeps `next`, so both lead back to the same page. */
export function AuthLink({ href, children }: { href: string; children: ReactNode }) {
  const search = useSyncExternalStore(
    never,
    () => window.location.search,
    () => '',
  );
  return (
    <ButtonLink variant="link" href={href + search}>
      {children}
    </ButtonLink>
  );
}
