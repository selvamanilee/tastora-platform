'use client';

import { useAdminOrder } from '@tastora/api-client/admin';
import { useApi, useInvalidate } from '@tastora/api-client/react';
import { finishOrderSchema, formatOrderNumber, formatPaise } from '@tastora/schemas';
import {
  type AdminOrder,
  FINISH_OUTCOMES,
  type FinishOutcome,
  type OrderEvent,
} from '@tastora/types';
import {
  Button,
  ButtonLink,
  Dialog,
  ProblemNotice,
  QueryView,
  Section,
  SelectField,
  TextArea,
  useCan,
  useForm,
} from '@tastora/ui';
import { useState } from 'react';
import { AdjustmentDialog } from './adjustment-dialog';
import { VEHICLE } from './delivery-partner-table';
import { formatDate, formatPercent } from './format';
import { DELIVERY_LABEL, EVENT_LABEL, OrderTag, STOP_REASON } from './order-labels';
import { PaymentTag, PROVIDER_LABEL } from './payment-labels';
import { ReasonDialog } from './reason-dialog';
import { Fact } from './review-parts';

export function OrderDetails({ id }: { id: string }) {
  return (
    <QueryView query={useAdminOrder(id)} loadingLabel="Loading order">
      {(order) => <Details order={order} />}
    </QueryView>
  );
}

function Details({ order }: { order: AdminOrder }) {
  const can = useCan();
  const { customer, bill, commission } = order;
  return (
    <>
      <OrderTag status={order.status} />
      <h1 className="display-type mt-3 text-4xl">
        Order {formatOrderNumber(order.number)} from {order.restaurantName}
      </h1>
      <p className="mt-1 text-muted-foreground">
        {order.branchName}, {formatDate(order.createdAt)}
        {order.readyBy && `, food due ${formatDate(order.readyBy)}`}
      </p>
      <Actions order={order} />

      <div className="grid gap-x-12 xl:grid-cols-2">
        <div>
          <Section title="What happened">
            <ol className="space-y-3">
              {order.timeline.map((event) => (
                <li key={event.status} className="flex flex-wrap justify-between gap-x-6">
                  <span>
                    <strong>{EVENT_LABEL[event.status]}</strong>
                    <span className="block">{describeEvent(event)}</span>
                  </span>
                  <time dateTime={event.at} className="text-muted-foreground">
                    {formatDate(event.at)}
                  </time>
                </li>
              ))}
            </ol>
          </Section>
          <Section title="Customer">
            <dl className="grid gap-4 sm:grid-cols-2">
              <Fact label="Name">
                {can('users:read') ? (
                  <ButtonLink variant="link" href={`/users/${customer.id}`} className="min-h-0">
                    {customer.name ?? 'No name'}
                  </ButtonLink>
                ) : (
                  (customer.name ?? 'No name')
                )}
              </Fact>
              <Fact label="Phone">{customer.phone}</Fact>
              <Fact label="Address">{order.address}</Fact>
              {order.instructions && <Fact label="Instructions">{order.instructions}</Fact>}
            </dl>
          </Section>
          <Section title="Delivery partners">
            {order.deliveries.length === 0 ? (
              <p>Nobody has been asked yet.</p>
            ) : (
              <ul className="divide-y divide-border">
                {order.deliveries.map((delivery) => (
                  <li key={delivery.id} className="flex justify-between gap-6 py-3 first:pt-0">
                    <span className="min-w-0">
                      {can('delivery-partners:read') ? (
                        <ButtonLink
                          variant="link"
                          href={`/delivery-partners/${delivery.partnerId}`}
                          className="min-h-0"
                        >
                          {delivery.partnerName ?? 'No name'}
                        </ButtonLink>
                      ) : (
                        <strong>{delivery.partnerName ?? 'No name'}</strong>
                      )}
                      <span className="block text-muted-foreground">
                        {[delivery.phone, VEHICLE[delivery.vehicle]].filter(Boolean).join(', ')}
                      </span>
                    </span>
                    <span className="text-right">
                      {DELIVERY_LABEL[delivery.status]}
                      <span className="block text-muted-foreground">
                        {formatDate(delivery.endedAt ?? delivery.offeredAt)}
                      </span>
                      {delivery.earnedPaise > 0 && (
                        <span className="block">Paid {formatPaise(delivery.earnedPaise)}</span>
                      )}
                      {delivery.collectedPaise > 0 && (
                        <span className="block">
                          Took {formatPaise(delivery.collectedPaise)} in cash
                        </span>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Section>
          {order.tickets.length > 0 && (
            <Section title="Questions to support">
              <ul className="space-y-2">
                {order.tickets.map(({ id, subject, isResolved }) => (
                  <li key={id}>
                    {can('support:work') ? (
                      <ButtonLink
                        variant="link"
                        href={`/support/${id}`}
                        className="min-h-0 text-left"
                      >
                        {subject}
                      </ButtonLink>
                    ) : (
                      subject
                    )}
                    <span className="text-muted-foreground">
                      {isResolved ? ' (resolved)' : ' (not resolved)'}
                    </span>
                  </li>
                ))}
              </ul>
            </Section>
          )}
        </div>
        <div>
          <Section title="Dishes">
            <ul className="space-y-2">
              {order.lines.map((line, index) => (
                <li key={index} className="flex justify-between gap-6">
                  <span className="min-w-0 break-words">
                    <strong>
                      {line.quantity} × {line.name}
                    </strong>
                    <span className="block text-muted-foreground">
                      {[line.variantName, ...line.addonNames].filter(Boolean).join(', ')}
                    </span>
                  </span>
                  <span className="tabular-nums">{formatPaise(line.totalPaise)}</span>
                </li>
              ))}
            </ul>
            <dl className="mt-5 border-t border-border pt-3">
              <Amount label="Food" paise={bill.subtotalPaise} />
              {bill.discountPaise > 0 && (
                <Amount
                  label={order.couponCode ? `Coupon ${order.couponCode}` : 'Discount'}
                  paise={-bill.discountPaise}
                />
              )}
              <Amount label="Packaging" paise={bill.packagingFeePaise} />
              <Amount label="Delivery" paise={bill.deliveryFeePaise} />
              <Amount label="Platform fee" paise={bill.platformFeePaise} />
              <Amount label="Tax" paise={bill.foodTaxPaise + bill.serviceTaxPaise} />
              <Amount label="Total" paise={bill.totalPaise} isTotal />
            </dl>
          </Section>
          <Section title="Payment">
            {order.payments.length === 0 ? (
              <p>Nothing to pay, or not started yet.</p>
            ) : (
              <ul className="space-y-3">
                {order.payments.map((payment) => (
                  <li key={payment.id} className="flex flex-wrap items-center gap-x-4 gap-y-1">
                    <PaymentTag status={payment.status} />
                    <span className="font-semibold tabular-nums">
                      {formatPaise(payment.amountPaise)}
                    </span>
                    {PROVIDER_LABEL[payment.provider]}
                    {payment.refundedPaise > 0 &&
                      `, ${formatPaise(payment.refundedPaise)} sent back`}
                    {can('payments:read') && (
                      <ButtonLink
                        variant="link"
                        href={`/payments/${payment.id}`}
                        className="min-h-0"
                      >
                        {can('payments:manage') ? 'See or refund' : 'See payment'}
                      </ButtonLink>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Section>
          <Section title="What the restaurant earns">
            {commission ? (
              <dl>
                <Amount
                  label={`Tastora’s commission, ${formatPercent(commission.basisPoints)} of the food`}
                  paise={commission.commissionPaise}
                />
                <Amount label="Restaurant" paise={commission.earningPaise} />
              </dl>
            ) : (
              <p>Nothing for this order, unless it’s delivered.</p>
            )}
            {commission && (
              <p className="mt-2 text-muted-foreground">
                {commission.isSettled ? 'In a settlement' : 'Not in a settlement yet'}
              </p>
            )}
            {order.adjustments.map(({ id, note, amountPaise }) => (
              <p key={id} className="mt-3 flex justify-between gap-6">
                <span className="min-w-0 break-words">Adjustment: {note}</span>
                <span className="tabular-nums">{formatPaise(amountPaise)}</span>
              </p>
            ))}
          </Section>
        </div>
      </div>
    </>
  );
}

const Amount = ({ label, paise, isTotal }: { label: string; paise: number; isTotal?: boolean }) => (
  <div className={`flex justify-between gap-6 py-1 ${isTotal ? 'text-lg font-bold' : ''}`}>
    <dt>{label}</dt>
    <dd className="tabular-nums">{formatPaise(paise)}</dd>
  </div>
);

const ACTOR: Record<OrderEvent['actor'], string> = {
  customer: 'By the customer',
  restaurant: 'By the restaurant',
  rider: 'By the delivery partner',
  staff: 'By Tastora staff',
  system: 'Automatically',
};
const describeEvent = ({ actor, reason }: OrderEvent): string =>
  reason ? `${ACTOR[actor]}. ${STOP_REASON[reason]}.` : ACTOR[actor];

type Step = 'stop' | 'release' | 'finish' | 'adjust';

function Actions({ order }: { order: AdminOrder }) {
  const can = useCan();
  const { client } = useApi();
  const invalidate = useInvalidate();
  const [step, setStep] = useState<Step>();
  const { id } = order;
  const refresh = () => invalidate('admin-orders', 'admin-dashboard');
  const close = () => setStep(undefined);
  const canAdjust = can('settlements:manage');
  const canManage = can('orders:manage');
  if (!canAdjust && !(canManage && (order.canStop || order.canRelease || order.canFinish))) {
    return null;
  }
  return (
    <div className="mt-6 flex flex-wrap gap-4">
      {canManage && order.canFinish && (
        <Button onClick={() => setStep('finish')}>Finish order</Button>
      )}
      {canManage && order.canRelease && (
        <Button variant="outline" onClick={() => setStep('release')}>
          Find another partner
        </Button>
      )}
      {canManage && order.canStop && (
        <Button variant="outline" onClick={() => setStep('stop')}>
          Cancel order
        </Button>
      )}
      {canAdjust && (
        <Button variant="outline" onClick={() => setStep('adjust')}>
          Adjust restaurant’s money
        </Button>
      )}
      {step === 'stop' && (
        <ReasonDialog
          title="Cancel this order?"
          hint="For staff. The customer gets back everything they paid."
          submitLabel="Cancel order"
          onSubmit={async (reason) => {
            await client.stopOrderForStaff(id, { reason });
            await refresh();
          }}
          onClose={close}
        />
      )}
      {step === 'release' && (
        <ReasonDialog
          title="Find another delivery partner?"
          hint="For staff. The partner loses this order, and we ask others."
          submitLabel="Find another partner"
          onSubmit={async (reason) => {
            await client.releasePartner(id, { reason });
            await refresh();
          }}
          onClose={close}
        />
      )}
      {step === 'finish' && (
        <Dialog title="Finish this order" onClose={close}>
          {(done) => <FinishForm order={order} onDone={done} />}
        </Dialog>
      )}
      {step === 'adjust' && (
        <AdjustmentDialog
          restaurant={{ id: order.restaurantId, name: order.restaurantName }}
          order={order}
          onClose={close}
        />
      )}
    </div>
  );
}

const OUTCOME: Record<FinishOutcome, string> = {
  delivered: 'The customer got the food',
  undelivered: 'The customer didn’t get the food',
};

function FinishForm({ order, onDone }: { order: AdminOrder; onDone: () => void }) {
  const { client } = useApi();
  const invalidate = useInvalidate();
  const form = useForm({
    schema: finishOrderSchema,
    initial: { outcome: '' as FinishOutcome, payPartner: true as boolean, reason: '' },
    onSubmit: async (input) => {
      await client.finishOrder(order.id, input);
      await invalidate('admin-orders', 'admin-dashboard');
      onDone();
    },
  });
  return (
    <form {...form.formProps} className="mt-4 space-y-5">
      <p>
        For an order the partner collected and never reported on. Ask the customer and the partner
        first, because this can’t be undone.
      </p>
      {form.formError && <ProblemNotice message={form.formError} />}
      <SelectField
        label="What happened?"
        hint={
          order.provider === 'cash'
            ? 'If they got it, the partner owes Tastora the cash.'
            : undefined
        }
        {...form.field('outcome')}
      >
        <option value="" disabled>
          Choose
        </option>
        {FINISH_OUTCOMES.map((outcome) => (
          <option key={outcome} value={outcome}>
            {OUTCOME[outcome]}
          </option>
        ))}
      </SelectField>
      <label className="flex min-h-11 cursor-pointer items-center gap-3">
        <input
          type="checkbox"
          className="size-5 shrink-0 accent-leaf"
          checked={form.values.payPartner}
          onChange={(event) => form.setValue('payPartner', event.target.checked)}
        />
        Pay the delivery partner for the trip
      </label>
      <TextArea label="How do you know?" hint="For staff" {...form.field('reason')} />
      <div className="flex items-center gap-6">
        <Button type="submit" disabled={form.pending}>
          {form.pending ? 'Finishing' : 'Finish order'}
        </Button>
        <Button variant="link" onClick={onDone} disabled={form.pending}>
          Go back
        </Button>
      </div>
    </form>
  );
}
