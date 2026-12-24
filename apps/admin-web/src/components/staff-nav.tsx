'use client';

import { useAuth } from '@tastora/api-client/react';
import { cn } from '@tastora/ui';
import type { Permission } from '@tastora/types';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const LINKS: { href: string; label: string; permission?: Permission }[] = [
  { href: '/', label: 'Status' },
  { href: '/users', label: 'Users', permission: 'users:read' },
];

export function StaffNav() {
  const auth = useAuth();
  const pathname = usePathname();
  const permissions = auth.status === 'signed-in' ? auth.user.permissions : [];
  return (
    <nav aria-label="Main" className="mt-3 flex min-h-12 gap-6">
      {auth.status === 'signed-in' &&
        LINKS.filter((l) => !l.permission || permissions.includes(l.permission)).map((link) => {
          const current = pathname === link.href;
          return (
            <Link
              key={link.href}
              href={link.href}
              aria-current={current ? 'page' : undefined}
              className={cn(
                'inline-flex min-h-12 items-center border-b-4 border-transparent font-semibold hover:border-leaf/40',
                current && 'border-leaf',
              )}
            >
              {link.label}
            </Link>
          );
        })}
    </nav>
  );
}
