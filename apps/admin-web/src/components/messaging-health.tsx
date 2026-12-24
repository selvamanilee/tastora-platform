'use client';

import { useMessagingHealth } from '@tastora/api-client/admin';
import type { MessagingHealth as Health } from '@tastora/types';
import { Figure, Figures, ProblemNotice, QueryView } from '@tastora/ui';

/** Sending takes seconds. Beyond this something is wrong. */
const SLOW_SECONDS = 180;
const NAME = { push: 'Notifications', email: 'Emails', sms: 'Text messages' };

export function MessagingHealth() {
  return (
    <section aria-labelledby="health" className="mb-10">
      <h2 id="health" className="mb-4 text-2xl font-bold">
        The last 24 hours
      </h2>
      <QueryView query={useMessagingHealth()} loadingLabel="Loading how sending goes">
        {(health) => <Content {...health} />}
      </QueryView>
    </section>
  );
}

function Content({ channels, waitingSeconds }: Health) {
  return (
    <>
      {waitingSeconds !== null && waitingSeconds > SLOW_SECONDS && (
        <div className="mb-6">
          <ProblemNotice
            message={`A message has waited ${Math.round(waitingSeconds / 60)} minutes.`}
          >
            <p>Check that the worker is running and that the provider can be reached.</p>
          </ProblemNotice>
        </div>
      )}
      <Figures>
        {channels.map(({ channel, isAvailable, sent, failed, skipped, waiting }) => (
          <Figure
            key={channel}
            label={`${NAME[channel]} sent`}
            note={
              isAvailable
                ? `${failed} failed, ${waiting} waiting, ${skipped} not needed`
                : 'Not set up on this server'
            }
          >
            {sent}
          </Figure>
        ))}
      </Figures>
    </>
  );
}
