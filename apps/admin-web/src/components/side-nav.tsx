'use client';

import { useAuth } from '@tastora/api-client/react';
import type { Permission } from '@tastora/types';
import { Button, cn } from '@tastora/ui';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';

interface NavLink {
  href: string;
  label: string;
  permission?: Permission;
}

const GROUPS: { title: string; links: NavLink[] }[] = [
  {
    title: 'Today',
    links: [
      { href: '/', label: 'Overview' },
      { href: '/orders', label: 'Orders', permission: 'orders:read' },
      { href: '/support', label: 'Support', permission: 'support:work' },
    ],
  },
  {
    title: 'Food',
    links: [
      { href: '/restaurants', label: 'Restaurants', permission: 'restaurants:read' },
      { href: '/branches', label: 'Branches', permission: 'restaurants:read' },
      { href: '/cuisines', label: 'Cuisines', permission: 'cuisines:manage' },
      { href: '/reviews', label: 'Reviews', permission: 'reviews:moderate' },
    ],
  },
  {
    title: 'People',
    links: [
      { href: '/users', label: 'Users', permission: 'users:read' },
      {
        href: '/delivery-partners',
        label: 'Delivery partners',
        permission: 'delivery-partners:read',
      },
      { href: '/permissions', label: 'Permissions', permission: 'permissions:manage' },
    ],
  },
  {
    title: 'Money',
    links: [
      { href: '/payments', label: 'Payments', permission: 'payments:read' },
      { href: '/settlements', label: 'Settlements', permission: 'settlements:read' },
      { href: '/partner-balances', label: 'Partner balances', permission: 'settlements:read' },
      { href: '/commission', label: 'Commission', permission: 'settlements:read' },
      { href: '/coupons', label: 'Coupons', permission: 'coupons:manage' },
    ],
  },
  {
    title: 'Reports',
    links: [
      { href: '/analytics', label: 'Analytics', permission: 'reports:read' },
      { href: '/finance', label: 'Money report', permission: 'reports:read' },
    ],
  },
  {
    title: 'Settings',
    links: [
      { href: '/charges', label: 'Charges', permission: 'charges:manage' },
      { href: '/commission-rates', label: 'Commission rates', permission: 'charges:manage' },
      { href: '/messages', label: 'Messages', permission: 'messages:manage' },
      { href: '/audit-log', label: 'Audit log', permission: 'audit:read' },
      { href: '/status', label: 'System status' },
    ],
  },
];

/** Every section, limited to what the signed-in person may open. A phone folds it away. */
export function SideNav() {
  const auth = useAuth();
  const pathname = usePathname();
  // The page it was opened on, so that following a link closes it.
  const [openOn, setOpenOn] = useState<string>();
  if (auth.status !== 'signed-in') return null;
  const isOpen = openOn === pathname;
  const { permissions } = auth.user;
  const groups = GROUPS.map(({ title, links }) => ({
    title,
    links: links.filter(({ permission }) => !permission || permissions.includes(permission)),
  })).filter(({ links }) => links.length > 0);

  return (
    <div className="border-b border-border px-5 py-3 sm:px-10 lg:w-60 lg:shrink-0 lg:border-r lg:border-b-0 lg:py-8 lg:pr-0 lg:pl-6">
      <Button
        variant="outline"
        className="lg:hidden"
        aria-expanded={isOpen}
        aria-controls="sections"
        onClick={() => setOpenOn(isOpen ? undefined : pathname)}
      >
        {isOpen ? 'Close menu' : 'Menu'}
      </Button>
      <nav
        id="sections"
        aria-label="Main"
        className={cn(
          'grid-cols-2 gap-x-6 gap-y-5 max-lg:mt-4 sm:grid-cols-3 lg:block lg:space-y-6',
          isOpen ? 'grid' : 'hidden',
        )}
      >
        {groups.map(({ title, links }) => (
          <div key={title}>
            <h2 className="pl-4 text-muted-foreground">{title}</h2>
            <ul>
              {links.map(({ href, label }) => {
                const current =
                  pathname === href || (href !== '/' && pathname.startsWith(`${href}/`));
                return (
                  <li key={href}>
                    <Link
                      href={href}
                      aria-current={current ? 'page' : undefined}
                      className={cn(
                        'flex min-h-11 items-center border-l-4 border-transparent pl-3 font-semibold hover:border-border lg:min-h-9',
                        current && 'border-leaf bg-muted hover:border-leaf',
                      )}
                    >
                      {label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
    </div>
  );
}
