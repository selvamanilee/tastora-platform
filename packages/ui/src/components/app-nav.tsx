'use client';

import { useAuth } from '@tastora/api-client/react';
import type { Permission } from '@tastora/types';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '../lib';

export interface NavLink {
  href: string;
  label: string;
  permission?: Permission;
  /** Something waiting there, such as new orders. */
  count?: number;
}

/** The main sections of an app, limited to what the signed-in person may open. */
export function AppNav({ links }: { links: NavLink[] }) {
  const auth = useAuth();
  const pathname = usePathname();
  const permissions = auth.status === 'signed-in' ? auth.user.permissions : [];

  return (
    <nav aria-label="Main" className="mt-3 flex min-h-12 gap-5 overflow-x-auto sm:gap-7">
      {auth.status === 'signed-in' &&
        links
          .filter((link) => !link.permission || permissions.includes(link.permission))
          .map(({ href, label, count }) => {
            const current = pathname === href || (href !== '/' && pathname.startsWith(`${href}/`));
            return (
              <Link
                key={href}
                href={href}
                aria-current={current ? 'page' : undefined}
                className={cn(
                  'inline-flex min-h-12 shrink-0 items-center border-b-4 border-transparent font-semibold -outline-offset-3 hover:border-current/40',
                  current && 'border-current',
                )}
              >
                {label}
                {!!count && (
                  <span className="ml-2 rounded-sm bg-turmeric px-1.5 text-leaf-deep tabular-nums">
                    {count}
                    <span className="sr-only"> new</span>
                  </span>
                )}
              </Link>
            );
          })}
    </nav>
  );
}
