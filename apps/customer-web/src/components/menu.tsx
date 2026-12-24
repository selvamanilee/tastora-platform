'use client';

import { ApiError } from '@tastora/api-client';
import {
  useAction,
  useApi,
  useAuth,
  useCart,
  useCartChange,
  useInvalidate,
  usePublicMenu,
} from '@tastora/api-client/react';
import { formatPaise } from '@tastora/schemas';
import type { MenuCategory, MenuItem, PublicRestaurant } from '@tastora/types';
import { Button, cn, Dialog, FoodMark, Photo, QueryView } from '@tastora/ui';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { type DishChoice, readChoice, toSearch } from '@/lib/dish-choice';
import { DishDialog } from './dish-dialog';
import { FilterToggle } from './filter-controls';

export function Menu({ restaurant }: { restaurant: PublicRestaurant }) {
  const query = usePublicMenu(restaurant.id, restaurant.branchId);
  return (
    <section aria-labelledby="menu" className="mt-12">
      <h2 id="menu" className="sr-only">
        Menu
      </h2>
      <QueryView query={query} loadingLabel="Loading the menu">
        {(menu) =>
          menu.length > 0 ? (
            <MenuList menu={menu} restaurant={restaurant} />
          ) : (
            <p className="text-lg">This restaurant has no dishes on its menu right now.</p>
          )
        }
      </QueryView>
    </section>
  );
}

/** Adds to the cart, by way of signing in if needed. `conflict` waits for a yes or no. */
function useAddDish({ slug, branchId }: PublicRestaurant) {
  const { client } = useApi();
  const signedIn = useAuth().status === 'signed-in';
  const change = useCartChange();
  const invalidate = useInvalidate();
  const router = useRouter();
  const [conflict, setConflict] = useState<{ choice: DishChoice; message: string }>();

  async function add(choice: DishChoice, replace = false): Promise<void> {
    if (!signedIn) {
      const back = `/restaurants/${encodeURIComponent(slug)}${toSearch(choice)}`;
      router.push(`/sign-in?next=${encodeURIComponent(back)}`);
      return;
    }
    try {
      await change(client.addCartItem({ ...choice, branchId, replace }));
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
      if (error.code === 'CART_FROM_ELSEWHERE') {
        setConflict({ choice, message: error.message });
        return;
      }
      // The menu on screen is out of date.
      if (error.code === 'ITEM_UNAVAILABLE' || error.code === 'OPTIONS_CHANGED') {
        void invalidate('public-menu');
      }
      throw error;
    }
  }

  return { add, conflict, dismiss: () => setConflict(undefined) };
}

function MenuList({ menu, restaurant }: { menu: MenuCategory[]; restaurant: PublicRestaurant }) {
  // Search results link to one dish. Signing in comes back to one, with what was chosen.
  const linked = readChoice(useSearchParams());
  const [openId, setOpenId] = useState(linked?.foodItemId ?? null);
  const { add, conflict, dismiss } = useAddDish(restaurant);
  const { data } = useCart();
  const inCart = (id: string) =>
    data?.cart?.lines.reduce((n, line) => n + (line.foodItemId === id ? line.quantity : 0), 0) ?? 0;
  const [vegOnly, setVegOnly] = useState(false);
  const items = menu.flatMap((category) => category.items);
  const openItem = items.find(({ id }) => id === openId);
  const hasChoice = new Set(items.map(({ foodType }) => foodType === 'veg')).size > 1;

  const shown = menu
    .map((category) => ({
      ...category,
      items: category.items.filter(({ foodType }) => !vegOnly || foodType === 'veg'),
    }))
    .filter((category) => category.items.length > 0);

  return (
    <>
      <div className="sticky top-0 z-10 -mx-5 flex items-center gap-6 border-b-2 border-leaf-deep bg-white px-5 sm:mx-0 sm:px-0">
        <nav aria-label="Menu categories" className="flex min-w-0 flex-1 gap-6 overflow-x-auto">
          {shown.map(({ id, name }) => (
            <a
              key={id}
              href={`#category-${id}`}
              className="inline-flex min-h-14 shrink-0 items-center font-semibold underline-offset-4 -outline-offset-3 hover:underline"
            >
              {name}
            </a>
          ))}
        </nav>
        {hasChoice && (
          <div className="shrink-0 py-2">
            <FilterToggle on={vegOnly} onChange={(value) => setVegOnly(value === 'true')}>
              Veg only
            </FilterToggle>
          </div>
        )}
      </div>
      {shown.map((category) => (
        <section
          key={category.id}
          id={`category-${category.id}`}
          aria-labelledby={`heading-${category.id}`}
          className="scroll-mt-20 pt-9"
        >
          <h3 id={`heading-${category.id}`} className="display-type text-[1.75rem]">
            {category.name}
          </h3>
          <ul className="mt-1 grid gap-x-12 lg:grid-cols-2">
            {category.items.map((item) => (
              <DishRow
                key={item.id}
                item={item}
                inCart={inCart(item.id)}
                onOpen={() => setOpenId(item.id)}
                onAdd={add}
              />
            ))}
          </ul>
        </section>
      ))}
      {openItem && (
        <DishDialog
          item={openItem}
          initial={linked?.foodItemId === openItem.id ? linked : undefined}
          onAdd={add}
          onClose={() => setOpenId(null)}
        />
      )}
      {conflict && (
        <NewCartDialog
          message={conflict.message}
          onConfirm={() => add(conflict.choice, true)}
          onClose={dismiss}
        />
      )}
    </>
  );
}

function NewCartDialog({
  message,
  onConfirm,
  onClose,
}: {
  message: string;
  onConfirm: () => Promise<void>;
  onClose: () => void;
}) {
  const { run, pending, error } = useAction();
  return (
    <Dialog title="Start a new cart?" onClose={onClose}>
      {(close) => (
        <>
          <p className="mt-4">{message}</p>
          {error && (
            <p role="alert" className="mt-4 font-semibold text-destructive">
              {error}
            </p>
          )}
          <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2">
            <Button
              disabled={pending}
              onClick={async () => {
                if (await run(onConfirm)) close();
              }}
            >
              {pending ? 'Starting' : 'Empty it and add this'}
            </Button>
            <Button variant="link" onClick={close}>
              Keep my cart
            </Button>
          </div>
        </>
      )}
    </Dialog>
  );
}

function DishRow({
  item,
  inCart,
  onOpen,
  onAdd,
}: {
  item: MenuItem;
  inCart: number;
  onOpen: () => void;
  onAdd: (choice: DishChoice) => Promise<void>;
}) {
  const { id, name, description, foodType, isAvailable, imageId, variants, addons } = item;
  const { run, pending, error } = useAction();
  const hasOptions = variants.length > 0 || addons.length > 0;
  return (
    <li className="flex justify-between gap-5 border-b border-border py-5">
      <div className="min-w-0">
        <h4 className="flex items-start gap-2 text-lg leading-snug font-bold">
          <span className="mt-1">
            <FoodMark type={foodType} />
          </span>
          {name}
        </h4>
        <p className="font-semibold">
          {variants.length > 1 && 'From '}
          {formatPaise(lowestPrice(item))}
        </p>
        {description && (
          <p className="mt-1 line-clamp-2 max-w-md text-muted-foreground">{description}</p>
        )}
        {!isAvailable ? (
          <p className="mt-2 font-semibold text-muted-foreground">Sold out</p>
        ) : (
          <div className="mt-2 flex flex-wrap items-center gap-x-5">
            {hasOptions ? (
              <Button variant="outline" onClick={onOpen} aria-label={`Choose options: ${name}`}>
                Choose options
              </Button>
            ) : (
              <Button
                variant="outline"
                aria-label={`Add to cart: ${name}`}
                disabled={pending}
                onClick={() =>
                  run(() => onAdd({ foodItemId: id, variantId: null, addonIds: [], quantity: 1 }))
                }
              >
                {pending ? 'Adding' : 'Add to cart'}
              </Button>
            )}
            {!hasOptions && (description || imageId) && (
              <Button variant="link" onClick={onOpen} aria-label={`See details: ${name}`}>
                See details
              </Button>
            )}
            <span role="status" className="font-semibold text-leaf">
              {inCart > 0 && `${inCart} in your cart`}
            </span>
          </div>
        )}
        {error && (
          <p role="alert" className="mt-2 font-semibold text-destructive">
            {error}
          </p>
        )}
      </div>
      {imageId && (
        <Photo
          id={imageId}
          alt=""
          className={cn('size-28 shrink-0', !isAvailable && 'opacity-60 grayscale')}
        />
      )}
    </li>
  );
}

const lowestPrice = ({ pricePaise, variants }: MenuItem) =>
  pricePaise + (variants.length ? Math.min(...variants.map((v) => v.priceDeltaPaise)) : 0);
