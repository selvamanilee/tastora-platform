'use client';

import { ApiError } from '@tastora/api-client';
import {
  useAction,
  useAddresses,
  useApi,
  useAuth,
  useCart,
  useCartChange,
  useInvalidate,
  useOrderPlaced,
  useQuote,
} from '@tastora/api-client/react';
import { applyCouponSchema, formatPaise } from '@tastora/schemas';
import type { Cart, Quote } from '@tastora/types';
import {
  Button,
  ButtonLink,
  PhoneCodeForm,
  ProblemNotice,
  QueryView,
  TextArea,
  TextField,
  useForm,
} from '@tastora/ui';
import { useRouter } from 'next/navigation';
import { type ReactNode, useState } from 'react';
import { AddressPicker } from './address-picker';
import { Bill } from './bill';
import { countItems } from './cart-link';
import { EmptyCart } from './cart-page';

const MAX_INSTRUCTIONS = 250;

export function Checkout() {
  const [placed, setPlaced] = useState(false);
  // The cart is already empty, and the order's page is on its way.
  if (placed) return <p role="status">Order saved. Taking you to it now.</p>;
  return <CheckoutSteps onPlaced={() => setPlaced(true)} />;
}

function CheckoutSteps({ onPlaced }: { onPlaced: () => void }) {
  // When the connection is lost while ordering, the order may exist and the cart be empty. Staying
  // on this cart lets the customer press the button again, which finds that order.
  const [unsure, setUnsure] = useState<Cart>();
  return (
    <QueryView query={useCart()} loadingLabel="Loading your cart">
      {({ cart: current }) => {
        const cart = current ?? unsure;
        return cart ? (
          <Steps cart={cart} onPlaced={onPlaced} onUnsure={() => setUnsure(cart)} />
        ) : (
          <EmptyCart />
        );
      }}
    </QueryView>
  );
}

interface StepsProps {
  cart: Cart;
  onPlaced: () => void;
  onUnsure: () => void;
}

function Steps({ cart, onPlaced, onUnsure }: StepsProps) {
  const auth = useAuth();
  const { client } = useApi();
  const addresses = useAddresses();
  const [chosenId, setChosenId] = useState<string>();
  const [instructions, setInstructions] = useState('');
  // The one saved or used last comes first.
  const addressId = chosenId ?? addresses.data?.[0]?.id;
  if (auth.status !== 'signed-in') return null;
  const { user, setUser } = auth;

  return (
    <div className="grid items-start gap-9 lg:grid-cols-[1fr_22rem] lg:gap-14">
      <div className="space-y-10">
        <Section title="Deliver to">
          <AddressPicker selectedId={addressId} onSelect={setChosenId} />
        </Section>
        <Section title="Mobile number">
          {user.phone ? (
            <p>
              The kitchen and delivery partner can call{' '}
              <span className="font-semibold whitespace-nowrap">{user.phone}</span>.{' '}
              <ButtonLink variant="link" href="/account">
                Change it in your account
              </ButtonLink>
            </p>
          ) : (
            <div className="max-w-md">
              <p className="mb-4">So that the kitchen and delivery partner can reach you.</p>
              <PhoneCodeForm
                submitLabel="Save number"
                onVerified={async (input) => setUser(await client.linkPhone(input))}
              />
            </div>
          )}
        </Section>
        <Section title="Delivery instructions">
          <TextArea
            label="Delivery instructions"
            hideLabel
            hint="Optional. Such as which gate to use, or not to ring the bell."
            maxLength={MAX_INSTRUCTIONS}
            value={instructions}
            onChange={(event) => setInstructions(event.target.value)}
          />
        </Section>
      </div>
      <Summary
        cart={cart}
        addressId={addressId}
        hasPhone={Boolean(user.phone)}
        instructions={instructions}
        onPlaced={onPlaced}
        onUnsure={onUnsure}
      />
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="mb-4 text-2xl font-bold">{title}</h2>
      {children}
    </section>
  );
}

function Summary({
  cart,
  addressId,
  hasPhone,
  instructions,
  onPlaced,
  onUnsure,
}: StepsProps & {
  addressId: string | undefined;
  hasPhone: boolean;
  instructions: string;
}) {
  const { client } = useApi();
  const router = useRouter();
  const invalidate = useInvalidate();
  const orderPlaced = useOrderPlaced();
  const { run, pending, error } = useAction();
  const query = useQuote(addressId);
  // One key for as long as this page is open: however often the button is pressed, or a lost
  // connection makes someone try again, it stays one order.
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const quote = query.data;
  const missing = !addressId
    ? 'Add an address to see the full bill.'
    : !hasPhone
      ? 'Add your mobile number to place the order.'
      : null;

  const placeOrder = (id: string, expectedTotalPaise: number) =>
    run(async () => {
      try {
        const order = await client.checkout({
          addressId: id,
          instructions,
          idempotencyKey,
          expectedTotalPaise,
        });
        onPlaced();
        orderPlaced(order);
        router.replace(`/orders/${order.id}`);
      } catch (cause) {
        if (cause instanceof ApiError && cause.status && cause.status < 500) {
          // Something changed since the bill was shown, so show what it is now.
          void invalidate('cart', 'quote');
        } else {
          onUnsure();
        }
        throw cause;
      }
    });

  return (
    <section aria-labelledby="bill" className="rounded-md bg-muted p-6 lg:sticky lg:top-6">
      <h2 id="bill" className="text-2xl font-bold">
        Your bill
      </h2>
      <p className="mt-1 flex flex-wrap items-center gap-x-4">
        {countItems(cart.itemCount)} from {cart.restaurant.name}
        <ButtonLink variant="link" href="/cart">
          Change
        </ButtonLink>
      </p>
      <Coupon cart={cart} problem={quote?.coupon?.problem ?? null} />
      <div className="mt-5">
        {addressId ? (
          <QueryView query={query} loadingLabel="Working out your bill">
            {(data) => <QuoteView quote={data} />}
          </QueryView>
        ) : (
          <p className="flex items-baseline justify-between gap-4 font-bold">
            Food
            <span className="tabular-nums">{formatPaise(cart.subtotalPaise)}</span>
          </p>
        )}
      </div>
      {error && (
        <div className="mt-4">
          <ProblemNotice message={error} />
        </div>
      )}
      {missing && <p className="mt-4 font-semibold">{missing}</p>}
      {quote?.bill && quote.problems.length === 0 && addressId && hasPhone && (
        <Button
          className="mt-5 w-full"
          disabled={pending || query.isFetching}
          onClick={() => placeOrder(addressId, quote.bill!.totalPaise)}
        >
          {pending
            ? 'Saving your order'
            : quote.bill.totalPaise > 0
              ? `Continue to pay ${formatPaise(quote.bill.totalPaise)}`
              : 'Place order'}
        </Button>
      )}
    </section>
  );
}

function QuoteView({ quote: { bill, coupon, problems } }: { quote: Quote }) {
  return (
    <>
      {bill && <Bill bill={bill} couponCode={coupon?.code ?? null} />}
      {problems.length > 0 && (
        <ul role="alert" className="mt-4 space-y-2 font-semibold text-destructive">
          {problems.map(({ code, message }) => (
            <li key={code}>{message}</li>
          ))}
        </ul>
      )}
    </>
  );
}

function Coupon({ cart: { couponCode }, problem }: { cart: Cart; problem: string | null }) {
  const { client } = useApi();
  const change = useCartChange();
  const { run, pending, error } = useAction();
  const form = useForm({
    schema: applyCouponSchema,
    initial: { code: '' },
    errorFields: { COUPON_REJECTED: 'code' },
    onSubmit: async ({ code }) => {
      await change(client.applyCoupon(code));
      form.setValue('code', '');
    },
  });

  if (couponCode) {
    return (
      <div className="mt-4 border-y border-border py-2">
        <p className="flex flex-wrap items-center justify-between gap-x-4">
          <span>
            Coupon <strong className="break-all">{couponCode}</strong>
          </span>
          <Button
            variant="link"
            aria-label={`Remove coupon ${couponCode}`}
            disabled={pending}
            onClick={() => run(() => change(client.removeCoupon()))}
          >
            Remove
          </Button>
        </p>
        {(error ?? problem) && (
          <p role="alert" className="pb-1 font-semibold text-destructive">
            {error ?? problem}
          </p>
        )}
      </div>
    );
  }
  return (
    <form {...form.formProps} className="mt-4">
      {form.formError && <ProblemNotice message={form.formError} />}
      <TextField
        label="Coupon code"
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        maxLength={20}
        {...form.field('code')}
        action={
          <Button type="submit" variant="link" className="pr-3.5" disabled={form.pending}>
            {form.pending ? 'Checking' : 'Apply'}
          </Button>
        }
      />
    </form>
  );
}
