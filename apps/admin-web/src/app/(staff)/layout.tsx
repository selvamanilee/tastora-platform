import { AccountLink, AppNav, RequireAuth, Wordmark } from '@tastora/ui';
import type { ReactNode } from 'react';

/** Every page in this group needs a signed-in member of staff. */
export default function StaffLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <header className="bg-steel px-5 pt-5 sm:px-10">
        <div className="mx-auto max-w-6xl">
          <div className="flex items-center justify-between gap-4">
            <Wordmark product="Admin" />
            <AccountLink />
          </div>
          <AppNav
            links={[
              { href: '/', label: 'Status' },
              { href: '/restaurants', label: 'Restaurants', permission: 'restaurants:read' },
              {
                href: '/delivery-partners',
                label: 'Delivery partners',
                permission: 'delivery-partners:read',
              },
              { href: '/cuisines', label: 'Cuisines', permission: 'cuisines:manage' },
              { href: '/coupons', label: 'Coupons', permission: 'coupons:manage' },
              { href: '/payments', label: 'Payments', permission: 'payments:read' },
              { href: '/charges', label: 'Charges', permission: 'charges:manage' },
              { href: '/users', label: 'Users', permission: 'users:read' },
            ]}
          />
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
