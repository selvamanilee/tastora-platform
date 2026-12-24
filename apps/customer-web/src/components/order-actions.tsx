'use client';

import { ApiError } from '@tastora/api-client';
import { useAction, useApi, useCartChange, useOrderChanged } from '@tastora/api-client/react';
import type { Order } from '@tastora/types';
import { Button, ButtonLink, Dialog, helpWithOrder, ProblemNotice } from '@tastora/ui';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

/** What a customer can still do with an order. */
export function OrderActions({ order }: { order: Order }) {
  const [cancelling, setCancelling] = useState(false);
  return (
    <div className="mt-6 flex flex-wrap items-start gap-x-6 gap-y-3">
      {order.status !== 'awaiting_payment' && <ReorderButton orderId={order.id} />}
      {order.canCancel && (
        <Button variant="link" onClick={() => setCancelling(true)}>
          Cancel this order
        </Button>
      )}
      <ButtonLink variant="link" href={helpWithOrder(order)}>
        Get help with this order
      </ButtonLink>
      {cancelling && (
        <Dialog title="Cancel this order?" onClose={() => setCancelling(false)}>
          {(close) => <CancelQuestion order={order} onDone={close} />}
        </Dialog>
      )}
    </div>
  );
}

function CancelQuestion({ order, onDone }: { order: Order; onDone: () => void }) {
  const { client } = useApi();
  const orderChanged = useOrderChanged();
  const { run, pending, error } = useAction();
  const isPaid = order.payment.paidAt !== null;
  return (
    <div className="mt-4 space-y-5">
      <p>
        {isPaid
          ? 'We’ll send back everything you paid.'
          : 'You haven’t paid anything yet, so there’s nothing to return.'}{' '}
        You can’t cancel once the kitchen starts cooking.
      </p>
      {error && <ProblemNotice message={error} />}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <Button
          disabled={pending}
          onClick={async () => {
            const worked = await run(async () => orderChanged(await client.cancelOrder(order.id)));
            if (worked) onDone();
          }}
        >
          {pending ? 'Cancelling' : 'Cancel order'}
        </Button>
        <Button variant="link" disabled={pending} onClick={onDone}>
          Keep it
        </Button>
      </div>
    </div>
  );
}

/** Fills the cart with the same dishes, after asking when that empties it first. */
export function ReorderButton({ orderId, label }: { orderId: string; label?: string }) {
  const { client } = useApi();
  const router = useRouter();
  const change = useCartChange();
  const { run, pending, error } = useAction();
  const [isAsking, setAsking] = useState(false);
  const [missing, setMissing] = useState<string[]>([]);

  const reorder = (replace: boolean) =>
    run(async () => {
      try {
        const result = await client.reorder(orderId, { replace });
        await change(Promise.resolve({ cart: result.cart }));
        if (result.missing.length === 0) router.push('/cart');
        setMissing(result.missing);
      } catch (cause) {
        if (!(cause instanceof ApiError && cause.code === 'CART_NOT_EMPTY')) throw cause;
        setAsking(true);
      }
    });

  return (
    <div>
      <Button
        variant="outline"
        disabled={pending}
        aria-label={label}
        onClick={() => reorder(false)}
      >
        {pending ? 'Filling your cart' : 'Order again'}
      </Button>
      {error && (
        <div className="mt-3">
          <ProblemNotice message={error} />
        </div>
      )}
      {isAsking && (
        <Dialog title="Empty your cart first?" onClose={() => setAsking(false)}>
          {(close) => (
            <>
              <p className="mt-4">
                Your cart already has food in it. We’ll replace it with this order.
              </p>
              <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-3">
                <Button
                  onClick={() => {
                    close();
                    void reorder(true);
                  }}
                >
                  Replace my cart
                </Button>
                <Button variant="link" onClick={close}>
                  Keep my cart
                </Button>
              </div>
            </>
          )}
        </Dialog>
      )}
      {missing.length > 0 && (
        <Dialog title="Some dishes are missing" onClose={() => setMissing([])}>
          {() => (
            <>
              <p className="mt-4">
                These are sold out or have changed, so we left them out: {missing.join(', ')}.
              </p>
              <ButtonLink href="/cart" className="mt-5">
                Go to your cart
              </ButtonLink>
            </>
          )}
        </Dialog>
      )}
    </div>
  );
}
