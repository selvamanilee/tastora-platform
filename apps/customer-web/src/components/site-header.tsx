'use client';

import { AccountLink, ButtonLink, Wordmark } from '@tastora/ui';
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
      <div className="mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 gap-y-3 lg:grid-cols-[auto_auto_1fr_auto_auto]">
        <Link href="/" className="justify-self-start rounded-sm">
          <Wordmark />
        </Link>
        <div className="col-span-2 flex items-center justify-between gap-4 lg:contents">
          <LocationButton />
          <CartLink />
        </div>
        <SearchBox
          key={search}
          initial={search}
          className="order-last col-span-2 lg:order-none lg:col-span-1 lg:col-start-3 lg:row-start-1"
        />
        <nav
          aria-label="Yours"
          className="col-start-2 row-start-1 flex gap-5 lg:col-start-4 lg:gap-7"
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

function LocationButton() {
  const { location } = useChosenLocation();
  const [open, setOpen] = useState(false);
  return (
    <div className="min-w-0 lg:col-start-2 lg:row-start-1">
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex min-h-11 max-w-full items-center gap-2 rounded-sm lg:max-w-64"
      >
        <Pin />
        {location ? (
          <>
            <span className="sr-only">Delivering to </span>
            <span className="truncate font-semibold">{location.label}</span>
            <span className="underline underline-offset-4">Change</span>
          </>
        ) : (
          <span className="font-semibold underline underline-offset-4">Choose your location</span>
        )}
      </button>
      {open && <LocationDialog onClose={() => setOpen(false)} />}
    </div>
  );
}
