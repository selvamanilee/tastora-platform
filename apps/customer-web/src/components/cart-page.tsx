'use client';

import { useAction, useApi, useCart, useCartChange } from '@tastora/api-client/react';
import { formatPaise } from '@tastora/schemas';
import type { Cart, CartLine, LineProblem } from '@tastora/types';
import { Button, ButtonLink, FoodMark, Photo, ProblemNotice, QueryView } from '@tastora/ui';
import { QuantityStepper } from './quantity-stepper';

const LINE_PROBLEM: Record<LineProblem, string> = {
  sold_out: 'Sold out',
  options_changed: 'Its options have changed. Remove it, then choose it again.',
};

export function CartContents() {
  return (
    <QueryView query={useCart()} loadingLabel="Loading your cart">
      {({ cart }) => (cart ? <Contents cart={cart} /> : <EmptyCart />)}
    </QueryView>
  );
}

export function EmptyCart() {
  return (
    <>
      <p className="max-w-xl text-lg">
        Your cart is empty. Open a restaurant’s menu and add what you feel like eating.
      </p>
      <ButtonLink href="/" className="mt-5">
        Find restaurants
      </ButtonLink>
    </>
  );
}

function Contents({ cart }: { cart: Cart }) {
  const { restaurant, branch, lines, subtotalPaise, problems } = cart;
  return (
    <div className="grid items-start gap-9 lg:grid-cols-[1fr_22rem] lg:gap-14">
      <section aria-labelledby="kitchen">
        <h2 id="kitchen" className="text-2xl font-bold">
          {restaurant.name}
        </h2>
        <p className="flex flex-wrap items-center gap-x-5 text-muted-foreground">
          {branch.name}
          <ButtonLink
            variant="link"
            href={`/restaurants/${restaurant.slug}`}
            className="text-foreground"
          >
            Add more dishes
          </ButtonLink>
        </p>
        <ul className="mt-2 divide-y divide-border border-y border-border">
          {lines.map((line) => (
            <Line key={line.id} line={line} />
          ))}
        </ul>
      </section>
      <section aria-labelledby="summary" className="rounded-md bg-muted p-6">
        <h2 id="summary" className="sr-only">
          Summary
        </h2>
        <p className="flex items-baseline justify-between gap-4 text-xl font-bold">
          Food
          <span className="tabular-nums">{formatPaise(subtotalPaise)}</span>
        </p>
        <p className="mt-1 text-muted-foreground">
          Delivery, tax and coupons come next, once we know your address.
        </p>
        {problems.length > 0 ? (
          <ul role="alert" className="mt-4 space-y-2 font-semibold text-destructive">
            {problems.map(({ code, message }) => (
              <li key={code}>{message}</li>
            ))}
          </ul>
        ) : (
          <ButtonLink href="/checkout" className="mt-5 w-full">
            Go to checkout
          </ButtonLink>
        )}
      </section>
    </div>
  );
}

function Line({ line }: { line: CartLine }) {
  const { client } = useApi();
  const change = useCartChange();
  const { run, pending, error } = useAction();
  const { id, name, foodType, imageId, quantity, problem } = line;
  const options = describeOptions(line);
  return (
    <li className="flex gap-4 py-5">
      {imageId && <Photo id={imageId} alt="" className="size-20 shrink-0" />}
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-4">
          <h3 className="flex min-w-0 items-start gap-2 text-lg leading-snug font-bold">
            <span className="mt-1">
              <FoodMark type={foodType} />
            </span>
            <span className="min-w-0 break-words">{name}</span>
          </h3>
          <span className="font-semibold tabular-nums">
            {problem ? '' : formatPaise(line.totalPaise)}
          </span>
        </div>
        {options && <p className="text-muted-foreground">{options}</p>}
        {problem && <p className="font-semibold text-destructive">{LINE_PROBLEM[problem]}</p>}
        <div className="mt-2 flex flex-wrap items-center gap-x-6 gap-y-1">
          {!problem && (
            <QuantityStepper
              name={name}
              quantity={quantity}
              disabled={pending}
              onChange={(next) => run(() => change(client.setCartQuantity(id, next)))}
            />
          )}
          <Button
            variant="link"
            aria-label={`Remove ${name}`}
            disabled={pending}
            onClick={() => run(() => change(client.removeCartItem(id)))}
          >
            Remove
          </Button>
        </div>
        {error && (
          <div className="mt-3">
            <ProblemNotice message={error} />
          </div>
        )}
      </div>
    </li>
  );
}

export const describeOptions = ({
  variantName,
  addonNames,
}: {
  variantName: string | null;
  addonNames: string[];
}): string => [variantName, ...addonNames].filter(Boolean).join(', ');
