'use client';

import { ApiError } from '@tastora/api-client';
import { useOrder } from '@tastora/api-client/react';
import { formatOrderNumber, formatPaise } from '@tastora/schemas';
import type { OrderStatus } from '@tastora/types';
import { ButtonLink, FoodMark, QueryView } from '@tastora/ui';
import { useState } from 'react';
import { formatDateTime } from '@/lib/format';
import { describeAddress } from './address-picker';
import { Bill } from './bill';
import { describeOptions } from './cart-page';
import { OrderActions } from './order-actions';
import { OrderProgress, OrderStatusTag, OrderTimeline } from './order-progress';
import { OrderTracking } from './order-tracking';
import { PaymentPanel, type PaymentPanelProps } from './payment-panel';
import { PaymentHistory } from './payment-history';

/** From when a delivery partner can be on the job until the food is handed over. */
const TRACKED: OrderStatus[] = ['preparing', 'ready', 'picked_up'];

export function OrderView({ id }: { id: string }) {
  // A payment that Razorpay reported to this page, but that we could not check yet.
  const [isConfirming, setConfirming] = useState(false);
  const query = useOrder(id, isConfirming);
  if (query.error instanceof ApiError && [400, 404].includes(query.error.status ?? 0)) {
    return (
      <>
        <h1 className="display-type text-4xl">We can’t find this order</h1>
        <p className="mt-4 text-lg">Check that you’re signed in with the account that placed it.</p>
        <ButtonLink href="/" className="mt-6">
          Find restaurants
        </ButtonLink>
      </>
    );
  }
  return (
    <QueryView query={query} loadingLabel="Loading your order">
      {(order) => (
        <Details
          order={order}
          isConfirming={isConfirming}
          onConfirming={() => setConfirming(true)}
        />
      )}
    </QueryView>
  );
}

function Details({ order, isConfirming, onConfirming }: PaymentPanelProps) {
  const { restaurantName, branchName, address, instructions, lines } = order;
  return (
    <>
      <OrderStatusTag status={order.status} />
      <h1 className="display-type mt-3 text-[clamp(1.875rem,4.5vw,2.75rem)]">
        Your order from {restaurantName}
      </h1>
      <p className="mt-1 text-muted-foreground">
        Order {formatOrderNumber(order.number)}, {branchName}, {formatDateTime(order.createdAt)}
      </p>
      {order.status === 'awaiting_payment' ? (
        <PaymentPanel order={order} isConfirming={isConfirming} onConfirming={onConfirming} />
      ) : (
        <OrderProgress order={order} />
      )}
      {TRACKED.includes(order.status) && <OrderTracking order={order} />}
      <OrderActions order={order} />
      <div className="mt-9 grid items-start gap-9 lg:grid-cols-[1fr_22rem] lg:gap-14">
        <div className="space-y-9">
          <OrderTimeline events={order.timeline} />
          <section aria-labelledby="dishes">
            <h2 id="dishes" className="text-2xl font-bold">
              Dishes
            </h2>
            <ul className="mt-3 divide-y divide-border border-y border-border">
              {lines.map((line, index) => (
                <li key={index} className="flex items-start gap-3 py-3">
                  <span className="mt-1">
                    <FoodMark type={line.foodType} />
                  </span>
                  <span className="min-w-0 flex-1 break-words">
                    <span className="font-semibold">
                      {line.quantity} × {line.name}
                    </span>
                    <span className="block text-muted-foreground">{describeOptions(line)}</span>
                  </span>
                  <span className="tabular-nums">{formatPaise(line.totalPaise)}</span>
                </li>
              ))}
            </ul>
          </section>
          <section aria-labelledby="address">
            <h2 id="address" className="text-2xl font-bold">
              Deliver to
            </h2>
            <p className="mt-3">{order.contactName}</p>
            <p>{describeAddress(address)}</p>
            {address.landmark && <p>{address.landmark}</p>}
            <p>{order.contactPhone}</p>
            {instructions && <p className="mt-3 whitespace-pre-line">{instructions}</p>}
          </section>
        </div>
        <div className="space-y-9">
          <section aria-labelledby="bill" className="rounded-md bg-muted p-6">
            <h2 id="bill" className="mb-4 text-2xl font-bold">
              Bill
            </h2>
            <Bill bill={order.bill} couponCode={order.couponCode} />
          </section>
          <PaymentHistory attempts={order.payment.attempts} />
        </div>
      </div>
    </>
  );
}
