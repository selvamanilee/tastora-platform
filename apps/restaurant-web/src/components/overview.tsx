'use client';

import {
  useAction,
  useApi,
  useBranches,
  useInvalidate,
  useRestaurant,
} from '@tastora/api-client/react';
import type { OwnRestaurant, RestaurantStatus, SetupStep } from '@tastora/types';
import { Button, ButtonLink, QueryView, StatusTag, type StatusTone } from '@tastora/ui';
import { OrdersSwitch } from './orders-switch';
import { ActionError, PageTitle, Section } from './parts';

const STATUS: Record<RestaurantStatus, { tone: StatusTone; label: string; message: string }> = {
  draft: {
    tone: 'neutral',
    label: 'Not sent yet',
    message: 'Finish the steps below, then send your restaurant for approval.',
  },
  in_review: {
    tone: 'waiting',
    label: 'In review',
    message: 'We’re checking your documents. You can keep working on your menu while you wait.',
  },
  approved: {
    tone: 'good',
    label: 'Approved',
    message: 'Your restaurant and menu are public. Ordering isn’t open yet.',
  },
  rejected: {
    tone: 'bad',
    label: 'Changes needed',
    message: 'Fix what’s listed here, then send it again.',
  },
  suspended: {
    tone: 'bad',
    label: 'Suspended',
    message: 'Customers can’t see your restaurant. Contact support to sort this out.',
  },
};

const STEPS: { step: SetupStep; title: string; detail: string; href: string }[] = [
  {
    step: 'branch',
    title: 'Add a branch',
    detail: 'Where you cook, and how far you deliver.',
    href: '/branches/new',
  },
  {
    step: 'hours',
    title: 'Set opening hours',
    detail: 'For every branch.',
    href: '/branches',
  },
  {
    step: 'documents',
    title: 'Upload your documents',
    detail: 'Your FSSAI licence and PAN card.',
    href: '/details#documents',
  },
  { step: 'menu', title: 'Add your menu', detail: 'At least one food item.', href: '/menu' },
];

export function Overview() {
  const query = useRestaurant();
  return (
    <QueryView query={query} loadingLabel="Loading your restaurant">
      {(restaurant) => <Content restaurant={restaurant} />}
    </QueryView>
  );
}

function Content({ restaurant }: { restaurant: OwnRestaurant }) {
  const { tone, label, message } = STATUS[restaurant.status];
  const preparing = restaurant.status === 'draft' || restaurant.status === 'rejected';
  return (
    <>
      <PageTitle>{restaurant.name}</PageTitle>
      <StatusTag tone={tone}>{label}</StatusTag>
      <p className="mt-3 max-w-2xl text-lg">{message}</p>
      {restaurant.statusReason && (
        <p className="mt-3 max-w-2xl border-l-4 border-destructive pl-4 whitespace-pre-line">
          {restaurant.statusReason}
        </p>
      )}
      {preparing && <Checklist restaurant={restaurant} />}
      <Branches />
    </>
  );
}

function Checklist({ restaurant }: { restaurant: OwnRestaurant }) {
  const { client } = useApi();
  const invalidate = useInvalidate();
  const { run, pending, error } = useAction();
  const left = restaurant.missing.length;

  return (
    <Section title={left ? `${left} ${left === 1 ? 'step' : 'steps'} left` : 'Ready to send'}>
      <ul className="max-w-2xl divide-y divide-border border-y border-border">
        {STEPS.map(({ step, title, detail, href }) => {
          const done = !restaurant.missing.includes(step);
          return (
            <li key={step} className="flex items-center justify-between gap-6 py-3">
              <div>
                <p className="font-semibold">{title}</p>
                <p className="text-muted-foreground">{detail}</p>
              </div>
              {done ? (
                <StatusTag tone="good">Done</StatusTag>
              ) : (
                <ButtonLink variant="link" href={href} className="shrink-0" aria-label={title}>
                  Start
                </ButtonLink>
              )}
            </li>
          );
        })}
      </ul>
      {left === 0 && (
        <div className="mt-6 max-w-2xl">
          <p className="mb-4">
            Check your name, FSSAI number, GSTIN and documents first. They can’t change after you
            send them.
          </p>
          <Button
            disabled={pending}
            onClick={() =>
              run(async () => {
                await client.submitRestaurant();
                await invalidate('restaurant');
              })
            }
          >
            {pending ? 'Sending' : 'Send for approval'}
          </Button>
          <ActionError message={error} />
        </div>
      )}
    </Section>
  );
}

function Branches() {
  const query = useBranches();
  if (query.data?.length === 0) return null;
  return (
    <Section title="Branches" hint="Pause a branch when the kitchen can’t take more orders.">
      <QueryView query={query} loadingLabel="Loading branches">
        {(branches) => (
          <ul className="max-w-2xl divide-y divide-border border-y border-border">
            {branches.map((branch) => (
              <li
                key={branch.id}
                className="flex flex-wrap items-center justify-between gap-x-6 py-2"
              >
                <ButtonLink variant="link" href={`/branches/${branch.id}`}>
                  {branch.name}
                </ButtonLink>
                <OrdersSwitch branch={branch} />
              </li>
            ))}
          </ul>
        )}
      </QueryView>
    </Section>
  );
}
