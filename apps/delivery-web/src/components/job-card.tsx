'use client';

import { useAction, useApi, useInvalidate } from '@tastora/api-client/react';
import {
  completeDeliverySchema,
  failDeliverySchema,
  formatMeters,
  formatOrderNumber,
  formatPaise,
} from '@tastora/schemas';
import {
  type CurrentJob,
  type DeliveryJob,
  UNDELIVERED_REASONS,
  type UndeliveredReason,
} from '@tastora/types';
import {
  ActionError,
  Button,
  ButtonLink,
  cn,
  Dialog,
  ProblemNotice,
  SelectField,
  TextField,
  useForm,
} from '@tastora/ui';
import { type ReactNode, useEffect, useState } from 'react';
import { formatTime } from '@/lib/format';

interface JobProps {
  job: DeliveryJob;
  /** Says how it went, once there is no job to show any more. */
  onDone: (done: { jobId: string; message: string }) => void;
}

/** One order, from the offer to the door. The stop to ride to next is the big one. */
export function JobCard({ job, onDone }: JobProps) {
  const { restaurant, customer } = job;
  const isOffer = job.status === 'offered';
  const hasFood = job.status === 'picked_up';
  return (
    <article aria-label={`Order ${formatOrderNumber(job.orderNumber)}`}>
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-2">
        <h2 className="display-type text-3xl">
          {isOffer ? 'New offer' : hasFood ? 'Take it to the customer' : 'Collect the food'}
        </h2>
        <p className="text-lg">
          You earn{' '}
          <span className="display-type text-3xl tabular-nums">{formatPaise(job.payPaise)}</span>
        </p>
      </div>
      {isOffer && <Countdown until={job.expiresAt!} />}

      <ol className="mt-6">
        <Stop
          isNow={!hasFood}
          isPassed={hasFood}
          title={`${restaurant.name}, ${restaurant.branchName}`}
          address={restaurant.address}
        >
          {job.status === 'accepted' && (
            <>
              <StopLinks stop={restaurant} phone={restaurant.phone} who="restaurant" />
              <p className="mt-5">Say this number at the counter:</p>
              <p className="display-type text-4xl tabular-nums">
                {formatOrderNumber(job.orderNumber)}
              </p>
              <Dishes job={job} />
              <PickUp job={job} />
            </>
          )}
        </Stop>
        <Stop
          isNow={hasFood}
          title={customer ? (customer.name ?? 'The customer') : job.area}
          address={
            customer
              ? customer.address
              : `${formatMeters(job.distanceMeters)} from the restaurant, in a straight line`
          }
        >
          {customer?.instructions && (
            <p className="mt-2 border-l-4 border-turmeric pl-3 whitespace-pre-line">
              {customer.instructions}
            </p>
          )}
          {hasFood && customer && (
            <>
              <StopLinks stop={customer} phone={customer.phone} who="customer" />
              <HandOver job={job} onDone={onDone} />
            </>
          )}
        </Stop>
      </ol>
      {isOffer && <Answer job={job} />}
      {!hasFood && job.collectPaise > 0 && (
        <p className="mt-5">
          The customer pays {formatPaise(job.collectPaise)} in cash. Carry some change.
        </p>
      )}
      {job.status === 'accepted' && <GiveUp job={job} />}
      {hasFood && <CannotDeliver job={job} onDone={onDone} />}
    </article>
  );
}

function Stop({
  title,
  address,
  isNow,
  isPassed = false,
  children,
}: {
  title: string;
  address: string;
  isNow: boolean;
  isPassed?: boolean;
  children?: ReactNode;
}) {
  return (
    <li className="group relative pb-8 pl-10 last:pb-0">
      <span
        aria-hidden
        className="absolute top-3 bottom-[-0.75rem] left-[0.6875rem] w-0.5 bg-kokum group-last:hidden"
      />
      <span
        aria-hidden
        className={cn(
          'absolute top-1 left-0 size-6 rounded-full border-4 border-kokum bg-white',
          isPassed && 'bg-kokum',
          isNow && 'bg-turmeric',
        )}
      />
      <h3 className={cn('text-xl font-bold break-words', isPassed && 'font-semibold')}>
        {title}
        {isPassed && <span className="font-normal text-muted-foreground"> (collected)</span>}
      </h3>
      <p className="break-words">{address}</p>
      {children}
    </li>
  );
}

function StopLinks({
  stop: { latitude, longitude },
  phone,
  who,
}: {
  stop: { latitude: number; longitude: number };
  phone: string | null;
  who: string;
}) {
  return (
    <div className="mt-4 flex flex-wrap gap-3">
      <ButtonLink
        href={`https://www.google.com/maps/dir/?api=1&destination=${latitude},${longitude}`}
        target="_blank"
        rel="noreferrer"
      >
        Open directions
      </ButtonLink>
      {phone && (
        <ButtonLink href={`tel:${phone}`} variant="outline">
          Call the {who}
        </ButtonLink>
      )}
    </div>
  );
}

function Dishes({ job }: { job: DeliveryJob }) {
  return (
    <ul className="mt-3" aria-label="Dishes">
      {job.dishes.map(({ name, quantity }, index) => (
        <li key={index}>
          {quantity} × {name}
        </li>
      ))}
    </ul>
  );
}

function Countdown({ until }: { until: string }) {
  const left = () => Math.max(0, Math.ceil((new Date(until).getTime() - Date.now()) / 1000));
  const [seconds, setSeconds] = useState(left);
  const invalidate = useInvalidate();
  useEffect(() => {
    const timer = setInterval(() => {
      const now = left();
      setSeconds(now);
      if (now === 0) void invalidate('delivery-job');
    }, 1000);
    return () => clearInterval(timer);
    // Only the time it ends matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [until]);
  return (
    <p className="mt-3 inline-block rounded-sm bg-turmeric px-2 py-0.5 font-semibold tabular-nums">
      {seconds > 0 ? `${seconds} ${seconds === 1 ? 'second' : 'seconds'} to answer` : 'Time’s up'}
    </p>
  );
}

/** Shows the state that follows at once, and looks again when the step was refused. */
function useJobStep() {
  const invalidate = useInvalidate();
  const action = useAction();
  const step = (work: () => Promise<CurrentJob>) =>
    action.run(() => work().finally(() => invalidate('delivery-job', 'delivery-profile')));
  return { ...action, step };
}

function Answer({ job }: { job: DeliveryJob }) {
  const { client } = useApi();
  const { step, pending, error } = useJobStep();
  return (
    <div className="mt-7">
      <div className="grid gap-3 sm:flex sm:gap-6">
        <Button
          className="min-h-14 text-lg sm:px-10"
          disabled={pending}
          onClick={() => step(() => client.acceptJob(job.id))}
        >
          {pending ? 'Saving' : 'Accept'}
        </Button>
        <Button
          variant="link"
          disabled={pending}
          onClick={() => step(() => client.rejectJob(job.id))}
        >
          Turn down
        </Button>
      </div>
      <ActionError message={error} />
    </div>
  );
}

function PickUp({ job }: { job: DeliveryJob }) {
  const { client } = useApi();
  const { step, pending, error } = useJobStep();
  const isReady = job.orderStatus === 'ready';
  return (
    <div className="mt-5">
      {!isReady && (
        <p className="mb-3">
          The kitchen is still cooking.
          {job.readyBy && ` It should be ready around ${formatTime(job.readyBy)}.`}
        </p>
      )}
      <Button
        className="min-h-14 w-full text-lg sm:w-auto sm:px-10"
        disabled={pending || !isReady}
        onClick={() => step(() => client.pickUpJob(job.id))}
      >
        {pending ? 'Saving' : 'I have the food'}
      </Button>
      <ActionError message={error} />
    </div>
  );
}

function HandOver({ job, onDone }: JobProps) {
  const { client } = useApi();
  const invalidate = useInvalidate();
  const form = useForm({
    schema: completeDeliverySchema,
    initial: { code: '' },
    onSubmit: async (input) => {
      await client.completeJob(job.id, input);
      const cash = job.collectPaise
        ? ` You hold ${formatPaise(job.collectPaise)} in cash for Tastora.`
        : '';
      const message = `Delivered. You earned ${formatPaise(job.payPaise)}.${cash}`;
      onDone({ jobId: job.id, message });
      await invalidate('delivery-job', 'earnings', 'deliveries');
    },
  });
  return (
    <>
      {job.collectPaise > 0 && (
        <p className="mt-6 rounded-md bg-turmeric p-4 text-lg">
          Take{' '}
          <span className="display-type text-2xl tabular-nums">
            {formatPaise(job.collectPaise)}
          </span>{' '}
          in cash before you hand over the food.
        </p>
      )}
      <form {...form.formProps} className="mt-6 max-w-sm space-y-4">
        {form.formError && <ProblemNotice message={form.formError} />}
        <TextField
          label="Customer’s delivery code"
          hint="The customer sees 4 digits on their order page. Ask for them at the door."
          inputMode="numeric"
          autoComplete="off"
          maxLength={4}
          {...form.field('code')}
        />
        <Button type="submit" className="min-h-14 w-full text-lg" disabled={form.pending}>
          {form.pending ? 'Checking' : 'Complete delivery'}
        </Button>
      </form>
    </>
  );
}

function GiveUp({ job }: { job: DeliveryJob }) {
  const { client } = useApi();
  const { step, pending, error } = useJobStep();
  const [asking, setAsking] = useState(false);
  return (
    <>
      <Button variant="link" className="mt-6" onClick={() => setAsking(true)}>
        I can’t do this one
      </Button>
      {asking && (
        <Dialog title="Give this order to someone else?" onClose={() => setAsking(false)}>
          {(close) => (
            <div className="mt-4 space-y-5">
              <p>You won’t be paid for it, and it may take a while before we can offer it again.</p>
              <ActionError message={error} />
              <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
                <Button
                  disabled={pending}
                  onClick={async () => {
                    if (await step(() => client.rejectJob(job.id))) close();
                  }}
                >
                  {pending ? 'Saving' : 'Give it up'}
                </Button>
                <Button variant="link" onClick={close} disabled={pending}>
                  Keep it
                </Button>
              </div>
            </div>
          )}
        </Dialog>
      )}
    </>
  );
}

const REASON: Record<UndeliveredReason, string> = {
  unreachable: 'Nobody comes to the door or answers the phone',
  wrong_address: 'The address is wrong',
  refused: 'The customer doesn’t want it, or won’t pay',
  other: 'Something happened on the way',
};

function CannotDeliver(props: JobProps) {
  const [asking, setAsking] = useState(false);
  return (
    <>
      <Button variant="link" className="mt-8" onClick={() => setAsking(true)}>
        I can’t hand it over
      </Button>
      {asking && (
        <Dialog title="What happened?" onClose={() => setAsking(false)}>
          {(close) => <CannotDeliverForm {...props} onClose={close} />}
        </Dialog>
      )}
    </>
  );
}

function CannotDeliverForm({ job, onDone, onClose }: JobProps & { onClose: () => void }) {
  const { client } = useApi();
  const invalidate = useInvalidate();
  const form = useForm({
    schema: failDeliverySchema,
    initial: { reason: '' },
    onSubmit: async (input) => {
      await client.failJob(job.id, input);
      onDone({
        jobId: job.id,
        message: 'We’ve recorded that this order couldn’t be delivered.',
      });
      onClose();
      await invalidate('delivery-job', 'earnings', 'deliveries');
    },
  });
  return (
    <form {...form.formProps} className="mt-4 space-y-5">
      <p>
        Call the customer first. This ends the delivery. We pay for the trip if you reached the
        address.
      </p>
      {form.formError && <ProblemNotice message={form.formError} />}
      <SelectField label="Reason" {...form.field('reason')}>
        <option value="">Choose a reason</option>
        {UNDELIVERED_REASONS.map((reason) => (
          <option key={reason} value={reason}>
            {REASON[reason]}
          </option>
        ))}
      </SelectField>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <Button type="submit" disabled={form.pending}>
          {form.pending ? 'Saving' : 'End delivery'}
        </Button>
        <Button variant="link" onClick={onClose} disabled={form.pending}>
          Keep trying
        </Button>
      </div>
    </form>
  );
}
