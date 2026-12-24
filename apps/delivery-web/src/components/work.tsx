'use client';

import { useAction, useApi, useDeliveryJob, useInvalidate } from '@tastora/api-client/react';
import type { OwnDeliveryPartner } from '@tastora/types';
import {
  ActionError,
  Button,
  cn,
  NewsList,
  ProblemNotice,
  QueryView,
  Switch,
  useChime,
} from '@tastora/ui';
import { useState } from 'react';
import { JobCard } from './job-card';
import { useLocationState } from './location';

/** The page a partner has open all day. */
export function Work({ partner }: { partner: OwnDeliveryPartner }) {
  const query = useDeliveryJob();
  const [done, setDone] = useState<{ jobId: string; message: string }>();
  const job = query.data?.job;
  const offers = job?.status === 'offered' ? [job.id] : [];
  const chime = useChime(query.data && offers);
  // Old news once there is another order.
  if (job && done && job.id !== done.jobId) setDone(undefined);
  return (
    <>
      <h1 className="sr-only">Work</h1>
      {partner.status === 'suspended' ? (
        <ProblemNotice message="Your account is suspended, so we won’t send you new orders.">
          <p>{partner.statusReason}</p>
        </ProblemNotice>
      ) : (
        <Availability partner={partner} isBusy={!!job} />
      )}
      <LocationProblem />
      {!job && (
        <div className="mt-4 flex items-center justify-between gap-6">
          <span>Sound for new orders</span>
          <Switch
            checked={chime.isOn}
            label="Sound for new orders"
            text={chime.isOn ? 'On' : 'Off'}
            onChange={chime.toggle}
          />
        </div>
      )}
      {query.data && query.error && (
        <div className="mt-6">
          <ProblemNotice message="We’ve lost the connection. We’ll keep trying." />
        </div>
      )}
      <div className="mt-8">
        <NewsList />
        <p role="status" className={cn(done && !job && 'mb-6 text-lg font-semibold')}>
          {!job && done?.message}
        </p>
        <QueryView query={query} loadingLabel="Looking for orders">
          {({ job: current }) =>
            current ? (
              <JobCard key={current.id} job={current} onDone={setDone} />
            ) : partner.isOnline ? (
              <p className="text-lg">
                Looking for an order near you. Keep this page open, and we’ll show it here.
              </p>
            ) : null
          }
        </QueryView>
      </div>
    </>
  );
}

function Availability({
  partner: { isOnline },
  isBusy,
}: {
  partner: OwnDeliveryPartner;
  /** The order matters more than this panel then, so it keeps out of the way. */
  isBusy: boolean;
}) {
  const { client } = useApi();
  const invalidate = useInvalidate();
  const { run, pending, error } = useAction();
  return (
    <section
      aria-label="Availability"
      className={cn(
        'rounded-md px-5',
        isBusy ? 'py-3' : 'py-5',
        isOnline ? 'bg-leaf text-white' : 'bg-steel',
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
        <p className={cn('display-type', isBusy ? 'text-xl' : 'text-3xl sm:text-4xl')}>
          {isOnline ? 'You’re online' : 'You’re offline'}
        </p>
        <Button
          className={isOnline ? undefined : 'min-h-14 px-7 text-lg'}
          variant={isOnline ? 'outline' : 'default'}
          disabled={pending}
          onClick={() =>
            run(async () => {
              await client.setAvailability({ isOnline: !isOnline });
              await invalidate('delivery-profile', 'delivery-job');
            })
          }
        >
          {pending ? 'Saving' : isOnline ? 'Go offline' : 'Go online'}
        </Button>
      </div>
      <p className={cn('mt-2 max-w-lg', isBusy && 'sr-only')}>
        {isOnline
          ? 'We share your location with a customer only while you have their food.'
          : 'Go online when you’re ready to ride. We’ll ask for your location to find orders near you.'}
      </p>
      <ActionError message={error} />
    </section>
  );
}

function LocationProblem() {
  const state = useLocationState();
  if (state !== 'blocked' && state !== 'unavailable') return null;
  return (
    <div className="mt-6">
      <ProblemNotice
        message={
          state === 'blocked'
            ? 'Your browser doesn’t let us see your location, so we can’t send you orders.'
            : 'We can’t find your location right now, so orders may not reach you.'
        }
      >
        <p>
          {state === 'blocked'
            ? 'Allow location for this site in your browser’s settings.'
            : 'Switch on location on your phone, or move to open sky.'}
        </p>
      </ProblemNotice>
    </div>
  );
}
