'use client';

import { useAction } from '@tastora/api-client/react';
import { formatPaise } from '@tastora/schemas';
import type { MenuItem } from '@tastora/types';
import { Button, Dialog, FoodMark, Photo } from '@tastora/ui';
import { type ReactNode, useState } from 'react';
import type { DishChoice } from '@/lib/dish-choice';
import { QuantityStepper } from './quantity-stepper';

/** Choose sizes and extras, and see what they come to. The server works out the real price. */
export function DishDialog({
  item,
  initial,
  onAdd,
  onClose,
}: {
  item: MenuItem;
  initial?: DishChoice;
  onAdd: (choice: DishChoice) => Promise<void>;
  onClose: () => void;
}) {
  const { name, description, foodType, imageId, pricePaise, variants, addons, isAvailable } = item;
  const [variantId, setVariantId] = useState(
    (variants.find(({ id }) => id === initial?.variantId) ?? variants[0])?.id ?? null,
  );
  const [addonIds, setAddonIds] = useState(() =>
    addons.map(({ id }) => id).filter((id) => initial?.addonIds.includes(id)),
  );
  const [quantity, setQuantity] = useState(initial?.quantity ?? 1);
  const { run, pending, error } = useAction();

  const variant = variants.find(({ id }) => id === variantId);
  const extras = addons.filter(({ id }) => addonIds.includes(id));
  const total =
    quantity *
    (pricePaise +
      (variant?.priceDeltaPaise ?? 0) +
      extras.reduce((sum, addon) => sum + addon.pricePaise, 0));

  const add = async (close: () => void) => {
    const choice = { foodItemId: item.id, variantId, addonIds, quantity };
    if (await run(() => onAdd(choice))) close();
  };

  return (
    <Dialog title={name} onClose={onClose}>
      {(close) => (
        <>
          {imageId && <Photo id={imageId} alt="" className="mt-4 aspect-[8/5] w-full" />}
          <p className="mt-3 flex items-start gap-2">
            <span className="mt-1">
              <FoodMark type={foodType} />
            </span>
            {description || formatPaise(pricePaise)}
          </p>
          {variants.length > 0 && (
            <Options legend="Choose one">
              {variants.map(({ id, name: label, priceDeltaPaise }) => (
                <Option key={id} label={label} price={formatPaise(pricePaise + priceDeltaPaise)}>
                  <input
                    type="radio"
                    name="variant"
                    checked={id === variantId}
                    onChange={() => setVariantId(id)}
                    className="size-5 accent-leaf"
                  />
                </Option>
              ))}
            </Options>
          )}
          {addons.length > 0 && (
            <Options legend="Add extras">
              {addons.map(({ id, name: label, pricePaise: price }) => (
                <Option key={id} label={label} price={price ? `+ ${formatPaise(price)}` : 'Free'}>
                  <input
                    type="checkbox"
                    checked={addonIds.includes(id)}
                    onChange={(event) =>
                      setAddonIds((ids) =>
                        event.target.checked ? [...ids, id] : ids.filter((other) => other !== id),
                      )
                    }
                    className="size-5 accent-leaf"
                  />
                </Option>
              ))}
            </Options>
          )}
          <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t-2 border-leaf-deep pt-4">
            <p>
              <output className="text-2xl font-bold">{formatPaise(total)}</output>
              {!isAvailable && <span className="block text-muted-foreground">Sold out</span>}
            </p>
            {isAvailable && (
              <QuantityStepper name={name} quantity={quantity} onChange={setQuantity} />
            )}
          </div>
          {error && (
            <p role="alert" className="mt-4 font-semibold text-destructive">
              {error}
            </p>
          )}
          <div className="mt-4 flex items-center gap-6">
            {isAvailable && (
              <Button className="flex-1" onClick={() => add(close)} disabled={pending}>
                {pending ? 'Adding' : 'Add to cart'}
              </Button>
            )}
            <Button variant="link" onClick={close}>
              Close
            </Button>
          </div>
        </>
      )}
    </Dialog>
  );
}

function Options({ legend, children }: { legend: string; children: ReactNode }) {
  return (
    <fieldset className="mt-5">
      <legend className="font-semibold">{legend}</legend>
      <div className="mt-1 divide-y divide-border">{children}</div>
    </fieldset>
  );
}

function Option({ label, price, children }: { label: string; price: string; children: ReactNode }) {
  return (
    <label className="flex min-h-12 cursor-pointer items-center gap-3">
      {children}
      <span className="flex-1">{label}</span>
      <span className="tabular-nums">{price}</span>
    </label>
  );
}
