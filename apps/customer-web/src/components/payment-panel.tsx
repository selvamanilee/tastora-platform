'use client';

import { useAction, useApi, useInvalidate, useOrderChanged } from '@tastora/api-client/react';
import { formatPaise } from '@tastora/schemas';
import type { Order } from '@tastora/types';
import { Button, ProblemNotice } from '@tastora/ui';
import type { ReactNode } from 'react';
import { formatTime } from '@/lib/format';
import { payWithRazorpay } from '@/lib/razorpay';

export interface PaymentPanelProps {
  order: Order;
  /** Whether this page knows of a payment that is not confirmed yet. */
  isConfirming: boolean;
  onConfirming: () => void;
}

/** For an order that is not paid yet. */
export function PaymentPanel(props: PaymentPanelProps) {
  const { order, isConfirming } = props;
  const { due, attempts } = order.payment;
  const total = formatPaise(order.bill.totalPaise);

  if (isConfirming || attempts.some(({ status }) => status === 'authorized')) {
    return (
      <Message>
        <span role="status">
          We’re confirming your payment. This page updates by itself. Please don’t pay again.
        </span>
      </Message>
    );
  }
  if (!due) {
    return (
      <Message>
        The time to pay has passed. We’re checking that no payment came in at the last moment, then
        we’ll cancel this order.
      </Message>
    );
  }
  return <PayNow {...props} due={due} total={total} />;
}

export const Message = ({ children }: { children: ReactNode }) => (
  <div className="mt-5 max-w-2xl text-lg">{children}</div>
);

function PayNow({
  order,
  onConfirming,
  due,
  total,
}: PaymentPanelProps & { due: NonNullable<Order['payment']['due']>; total: string }) {
  const { client } = useApi();
  const orderChanged = useOrderChanged();
  const invalidate = useInvalidate();
  const online = useAction();
  const cash = useAction();
  const pending = online.pending || cash.pending;
  const [latest] = order.payment.attempts;
  const { payBy, canPayOnline, cashProblem } = due;

  const payOnline = () =>
    online.run(async () => {
      const start = await client.createPayment({ orderId: order.id, provider: 'razorpay' });
      const paid = start.checkout && (await payWithRazorpay(start.checkout, payBy));
      if (!start.checkout) return orderChanged(start.order);
      // Closed without paying, or after a failure that is on the order by now.
      if (!paid) return invalidate('order');
      try {
        return orderChanged(await client.verifyPayment(paid));
      } catch {
        // The money may well have been taken, so asking to pay again would be wrong.
        onConfirming();
      }
    });
  const payCash = () =>
    cash.run(async () => {
      const { order: placed } = await client.createPayment({ orderId: order.id, provider: 'cash' });
      orderChanged(placed);
    });

  return (
    <section aria-labelledby="pay" className="mt-7 max-w-2xl border-y-2 border-leaf-deep py-6">
      <h2 id="pay" className="text-2xl font-bold">
        How would you like to pay?
      </h2>
      <p className="mt-1">
        We’ll hold your order until {formatTime(payBy)}. It’s placed once you’ve paid or chosen
        cash.
      </p>
      {latest?.status === 'failed' && (
        <div className="mt-4">
          <ProblemNotice
            message={`Your last payment didn’t go through. ${latest.failureReason ?? ''} If money left your account, your bank will return it.`}
          />
        </div>
      )}
      {(online.error ?? cash.error) && (
        <div className="mt-4">
          <ProblemNotice message={(online.error ?? cash.error)!} />
        </div>
      )}
      <div className="mt-5 grid gap-6 sm:grid-cols-2">
        <div>
          <Button className="w-full" disabled={pending || !canPayOnline} onClick={payOnline}>
            {online.pending ? 'Waiting for your payment' : `Pay ${total} online`}
          </Button>
          <p className="mt-2 text-muted-foreground">
            {canPayOnline
              ? 'By UPI, card or net banking. Razorpay handles the payment, and we never see your card.'
              : 'Paying online isn’t available right now.'}
          </p>
        </div>
        <div>
          <Button
            className="w-full"
            variant="outline"
            disabled={pending || cashProblem !== null}
            onClick={payCash}
          >
            {cash.pending ? 'Placing your order' : 'Pay in cash on delivery'}
          </Button>
          <p className="mt-2 text-muted-foreground">
            {cashProblem ?? `Have ${total} ready when your food arrives.`}
          </p>
        </div>
      </div>
    </section>
  );
}
