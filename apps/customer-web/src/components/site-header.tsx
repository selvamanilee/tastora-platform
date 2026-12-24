'use client';

import { useAuth, useNotifications } from '@tastora/api-client/react';
import { AccountLink, ButtonLink, cn, Wordmark } from '@tastora/ui';
import Link from 'next/link';
import { useState } from 'react';
import { useChosenLocation } from '@/lib/location';
import { CartLink } from './cart-link';
import { Pin } from './icons';
import { LocationDialog } from './location-picker';
import { SearchBox } from './search-box';

/** The top of every page except the first visit and signing in. */
export function SiteHeader({ search }: { search?: string }) {
  return (
    <header className="bg-turmeric px-5 pt-4 pb-5 text-leaf-deep sm:px-10">
      <div className="mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 gap-y-3 xl:grid-cols-[auto_auto_1fr_auto_auto_auto]">
        <Link href="/" className="justify-self-start rounded-sm">
          <Wordmark />
        </Link>
        <div className="col-span-2 flex items-center justify-between gap-4 xl:contents">
          <LocationButton />
          {/* Beside the cart, because a phone's first row has no space for a count. */}
          <OrdersLink />
          <CartLink />
        </div>
        <SearchBox
          key={search}
          initial={search}
          className="order-last col-span-2 xl:order-none xl:col-span-1 xl:col-start-3 xl:row-start-1"
        />
        <nav
          aria-label="Yours"
          className="col-start-2 row-start-1 flex gap-5 max-[359px]:gap-3 max-[359px]:[&_a]:text-sm xl:col-start-5 xl:gap-6"
        >
          <ButtonLink variant="link" href="/favourites">
            Favourites
          </ButtonLink>
          <AccountLink />
        </nav>
      </div>
    </header>
  );
}

function OrdersLink() {
  const unread = useNotifications().data?.unreadCount;
  const auth = useAuth();
  if (auth.status !== 'signed-in') return null;
  return (
    <ButtonLink
      variant="link"
      href="/orders"
      aria-label={unread ? `Orders, ${unread} new` : undefined}
      className={cn('ml-auto shrink-0 xl:col-start-4 xl:row-start-1', unread && 'gap-1.5')}
    >
      Orders
      {!!unread && (
        <span className="rounded-sm bg-leaf-deep px-1.5 text-white tabular-nums">{unread}</span>
      )}
    </ButtonLink>
  );
}

function LocationButton() {
  const { location } = useChosenLocation();
  const [open, setOpen] = useState(false);
  return (
    <div className={cn('min-w-0 xl:col-start-2 xl:row-start-1', !location && 'xl:min-w-max')}>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex min-h-11 max-w-full items-center gap-2 rounded-sm xl:max-w-64"
      >
        <Pin />
        {location ? (
          <>
            <span className="sr-only">Delivering to </span>
            <span className="truncate font-semibold">{location.label}</span>
            <span className="underline underline-offset-4">Change</span>
          </>
        ) : (
          <span className="text-left font-semibold underline underline-offset-4 xl:whitespace-nowrap">
            Choose your location
          </span>
        )}
      </button>
      {open && <LocationDialog onClose={() => setOpen(false)} />}
    </div>
  );
}
