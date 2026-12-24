'use client';

import { useAction, useApi, useInvalidate, useOrderChanged } from '@tastora/api-client/react';
import { formatPaise } from '@tastora/schemas';
import type { Order, OrderStatus } from '@tastora/types';
import { Button, ButtonLink, ProblemNotice, StatusTag, type StatusTone } from '@tastora/ui';
import type { ReactNode } from 'react';
import { formatTime } from '@/lib/format';
import { payWithRazorpay } from '@/lib/razorpay';

const STATUS: Record<OrderStatus, [StatusTone, string]> = {
  awaiting_payment: ['waiting', 'Waiting for payment'],
  placed: ['good', 'Order placed'],
  payment_failed: ['bad', 'Not paid'],
};

export function OrderStatusTag({ order }: { order: Order }) {
  const [tone, label] = STATUS[order.status];
  return <StatusTag tone={tone}>{label}</StatusTag>;
}

export interface PaymentPanelProps {
  order: Order;
  /** Whether this page knows of a payment that is not confirmed yet. */
  isConfirming: boolean;
  onConfirming: () => void;
}

/** What the customer has to do about paying, or has done. */
export function PaymentPanel(props: PaymentPanelProps) {
  const { order, isConfirming } = props;
  const { due, provider, attempts } = order.payment;
  const total = formatPaise(order.bill.totalPaise);

  if (order.status === 'placed') {
    return (
      <Message>
        {provider === 'cash'
          ? `Pay ${total} in cash when your food arrives.`
          : provider === 'razorpay'
            ? `You paid ${total} online.`
            : 'Your coupon covered everything, so there’s nothing to pay.'}{' '}
        {/* Restaurants get their order queue in the next phase. Until then, say what is true. */}
        Restaurants can’t receive orders through Tastora yet, so the kitchen hasn’t been told to
        cook.
      </Message>
    );
  }
  if (order.status === 'payment_failed') {
    const isReturning = attempts.some(({ refunds }) => refunds.length > 0);
    return (
      <Message>
        This order wasn’t paid in time, so we cancelled it.{' '}
        {isReturning
          ? 'Your payment came too late, and we’re sending it back in full.'
          : 'If money left your account, it will be returned.'}
        <ButtonLink href="/" className="mt-5 flex w-fit">
          Find restaurants
        </ButtonLink>
      </Message>
    );
  }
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

const Message = ({ children }: { children: ReactNode }) => (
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
