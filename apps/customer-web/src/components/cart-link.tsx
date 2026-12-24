'use client';

import { useCart } from '@tastora/api-client/react';
import { formatPaise } from '@tastora/schemas';
import { ButtonLink, cn } from '@tastora/ui';
import Link from 'next/link';

export const countItems = (count: number) => `${count} ${count === 1 ? 'item' : 'items'}`;

/** In the header. Beside the location on a phone, last on a wide screen. */
export function CartLink() {
  const count = useCart().data?.cart?.itemCount ?? 0;
  return (
    <ButtonLink
      variant={count ? 'default' : 'link'}
      href="/cart"
      aria-label={count ? `Cart, ${countItems(count)}` : undefined}
      className={cn(
        'shrink-0 xl:col-start-6 xl:row-start-1',
        count > 0 && 'gap-2 bg-leaf-deep px-4',
      )}
    >
      Cart
      {count > 0 && <span className="tabular-nums">{count}</span>}
    </ButtonLink>
  );
}

/** Stays at the bottom of a restaurant's page while the cart holds its food. */
export function CartBar({ restaurantId }: { restaurantId: string }) {
  const cart = useCart().data?.cart;
  if (cart?.restaurant.id !== restaurantId) return null;
  return (
    <div className="sticky bottom-0 z-10 -mx-5 mt-10 bg-leaf-deep sm:mx-0 sm:mb-4 sm:rounded-md">
      <Link
        href="/cart"
        className="flex min-h-14 items-center justify-between gap-4 rounded-md px-5 text-white -outline-offset-4 outline-turmeric"
      >
        <span className="tabular-nums">
          {countItems(cart.itemCount)}, {formatPaise(cart.subtotalPaise)}
        </span>
        <span className="font-semibold underline underline-offset-4">View cart</span>
      </Link>
    </div>
  );
}
