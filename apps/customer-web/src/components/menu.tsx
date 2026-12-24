'use client';

import { usePublicMenu } from '@tastora/api-client/react';
import { formatPaise } from '@tastora/schemas';
import type { MenuCategory, MenuItem } from '@tastora/types';
import { Button, cn, FoodMark, Photo, QueryView } from '@tastora/ui';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { DishDialog } from './dish-dialog';
import { FilterToggle } from './filter-controls';

export function Menu({ restaurantId, branchId }: { restaurantId: string; branchId: string }) {
  const query = usePublicMenu(restaurantId, branchId);
  return (
    <section aria-labelledby="menu" className="mt-12">
      <h2 id="menu" className="sr-only">
        Menu
      </h2>
      <QueryView query={query} loadingLabel="Loading the menu">
        {(menu) =>
          menu.length > 0 ? (
            <MenuList menu={menu} />
          ) : (
            <p className="text-lg">This restaurant has no dishes on its menu right now.</p>
          )
        }
      </QueryView>
    </section>
  );
}

function MenuList({ menu }: { menu: MenuCategory[] }) {
  // Search results link to one dish.
  const linked = useSearchParams().get('dish');
  const [openId, setOpenId] = useState(linked);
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
              <DishRow key={item.id} item={item} onOpen={() => setOpenId(item.id)} />
            ))}
          </ul>
        </section>
      ))}
      {openItem && <DishDialog item={openItem} onClose={() => setOpenId(null)} />}
    </>
  );
}

function DishRow({ item, onOpen }: { item: MenuItem; onOpen: () => void }) {
  const { name, description, foodType, isAvailable, imageId, variants, addons } = item;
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
          (hasOptions || description || imageId) && (
            <Button
              variant="link"
              onClick={onOpen}
              aria-label={`${hasOptions ? 'See options' : 'See details'}: ${name}`}
            >
              {hasOptions ? 'See options' : 'See details'}
            </Button>
          )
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
