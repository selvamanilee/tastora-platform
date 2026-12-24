'use client';

import { useAdminPayment, useApi, useAuth, useInvalidate } from '@tastora/api-client/react';
import { formatPaise, parseRupees, refundSchema, toRupeeText } from '@tastora/schemas';
import type { AdminPayment } from '@tastora/types';
import {
  Button,
  Dialog,
  ProblemNotice,
  QueryView,
  TextArea,
  TextField,
  useForm,
} from '@tastora/ui';
import { type ReactNode, useState } from 'react';
import { formatDate } from './format';
import { AttemptTag, PaymentTag, PROVIDER_LABEL, REASON_LABEL, RefundTag } from './payment-labels';

type Attempt = AdminPayment['attempts'][number];

export function PaymentDetails({ id }: { id: string }) {
  return (
    <QueryView query={useAdminPayment(id)} loadingLabel="Loading payment">
      {(payment) => <Details payment={payment} />}
    </QueryView>
  );
}

function Details({ payment }: { payment: AdminPayment }) {
  const auth = useAuth();
  const canRefund =
    auth.status === 'signed-in' && auth.user.permissions.includes('payments:manage');
  const [refunding, setRefunding] = useState<Attempt>();

  return (
    <div className="max-w-3xl">
      <PaymentTag status={payment.status} />
      <h1 className="display-type mt-3 text-4xl">
        {formatPaise(payment.amountPaise)} to {payment.restaurantName}
      </h1>
      <dl className="mt-6 grid gap-x-9 gap-y-4 sm:grid-cols-2">
        <Fact label="Customer">
          {payment.customerName ?? 'No name yet'}
          <span className="block text-muted-foreground">{payment.customerContact}</span>
        </Fact>
        <Fact label="Paid by">{PROVIDER_LABEL[payment.provider]}</Fact>
        <Fact label="Started">{formatDate(payment.createdAt)}</Fact>
        <Fact label="Paid">{payment.paidAt ? formatDate(payment.paidAt) : 'Not yet'}</Fact>
        <Fact label="Order">
          <span className="break-all">{payment.orderId}</span>
        </Fact>
      </dl>
      {payment.provider === 'razorpay' && (
        <section aria-labelledby="attempts" className="mt-10">
          <h2 id="attempts" className="text-2xl font-bold">
            Tries at paying
          </h2>
          {payment.attempts.length === 0 && (
            <p className="mt-3">The customer opened the payment window, but didn’t try to pay.</p>
          )}
          <ul className="mt-3 divide-y divide-border">
            {payment.attempts.map((attempt) => (
              <li key={attempt.id} className="py-4">
                <p className="flex flex-wrap items-center gap-x-4 gap-y-1">
                  <AttemptTag status={attempt.status} />
                  <span className="font-semibold tabular-nums">
                    {formatPaise(attempt.amountPaise)}
                  </span>
                  <span className="text-muted-foreground">{formatDate(attempt.startedAt)}</span>
                </p>
                <p className="mt-1 break-all text-muted-foreground">
                  {attempt.reference}
                  {attempt.method && `, by ${attempt.method}`}
                  {attempt.feePaise !== null && `, Razorpay’s fee ${formatPaise(attempt.feePaise)}`}
                </p>
                {attempt.failureReason && <p className="mt-1">{attempt.failureReason}</p>}
                {attempt.refunds.length > 0 && (
                  <ul className="mt-3 space-y-3 border-l-4 border-steel pl-4">
                    {attempt.refunds.map((refund) => (
                      <li key={refund.id}>
                        <p className="flex flex-wrap items-center gap-x-4 gap-y-1">
                          <RefundTag status={refund.status} />
                          <span className="font-semibold tabular-nums">
                            {formatPaise(refund.amountPaise)}
                          </span>
                          <span className="text-muted-foreground">
                            {formatDate(refund.createdAt)}
                          </span>
                        </p>
                        <p>
                          {refund.requestedBy
                            ? `Asked for by ${refund.requestedBy}`
                            : REASON_LABEL[refund.reason]}
                        </p>
                        {refund.note && <p className="break-words">{refund.note}</p>}
                        {refund.failureReason && (
                          <p className="font-semibold text-destructive">{refund.failureReason}</p>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
                {canRefund && attempt.refundablePaise > 0 && (
                  <Button variant="outline" className="mt-4" onClick={() => setRefunding(attempt)}>
                    Refund
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      {refunding && (
        <Dialog title="Refund this payment" onClose={() => setRefunding(undefined)}>
          {(close) => <RefundForm paymentId={payment.id} attempt={refunding} onDone={close} />}
        </Dialog>
      )}
    </div>
  );
}

const Fact = ({ label, children }: { label: string; children: ReactNode }) => (
  <div>
    <dt className="font-semibold">{label}</dt>
    <dd>{children}</dd>
  </div>
);

function RefundForm({
  paymentId,
  attempt,
  onDone,
}: {
  paymentId: string;
  attempt: Attempt;
  onDone: () => void;
}) {
  const { client } = useApi();
  const invalidate = useInvalidate();
  // One id for as long as the form is open, so that pressing the button again refunds once.
  const [id] = useState(() => crypto.randomUUID());
  const form = useForm({
    schema: refundSchema,
    initial: { amountPaise: toRupeeText(attempt.refundablePaise), note: '' },
    prepare: ({ amountPaise, note }) => ({
      id,
      attemptId: attempt.id,
      amountPaise: parseRupees(amountPaise),
      note,
    }),
    errorFields: { REFUND_TOO_LARGE: 'amountPaise' },
    onSubmit: async (input) => {
      await client.refundPayment(paymentId, input);
      await invalidate('admin-payments');
      onDone();
    },
  });

  return (
    <form {...form.formProps} className="mt-5 space-y-5">
      <p>The money goes back to where it came from. This can’t be undone.</p>
      {form.formError && <ProblemNotice message={form.formError} />}
      <TextField
        label="Amount"
        hint={`Up to ${formatPaise(attempt.refundablePaise)}`}
        prefix="₹"
        inputMode="decimal"
        {...form.field('amountPaise')}
      />
      <TextArea
        label="Reason"
        hint="For staff. The customer doesn’t see it."
        {...form.field('note')}
      />
      <div className="flex items-center gap-6">
        <Button type="submit" disabled={form.pending}>
          {form.pending ? 'Sending the refund' : 'Send refund'}
        </Button>
        <Button variant="link" onClick={onDone} disabled={form.pending}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
