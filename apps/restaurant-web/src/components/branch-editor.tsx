'use client';

import { useAction, useApi, useBranches, useInvalidate, useMenu } from '@tastora/api-client/react';
import type { Branch, MenuItem } from '@tastora/types';
import {
  Button,
  ButtonLink,
  Dialog,
  FoodMark,
  ProblemNotice,
  QueryView,
  Switch,
} from '@tastora/ui';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { BranchForm } from './branch-form';
import { HolidayEditor } from './holiday-editor';
import { HoursEditor } from './hours-editor';
import { OrdersSwitch } from './orders-switch';
import { ActionError, BackLink, PageTitle, Section } from './parts';

export function BranchEditor({ id }: { id: string }) {
  const query = useBranches();
  return (
    <>
      <BackLink href="/branches">All branches</BackLink>
      <QueryView query={query} loadingLabel="Loading branch">
        {(branches) => {
          const branch = branches.find((b) => b.id === id);
          return branch ? (
            <Editor key={branch.id} branch={branch} />
          ) : (
            <ProblemNotice message="This branch doesn’t exist, or it was removed." />
          );
        }}
      </QueryView>
    </>
  );
}

function Editor({ branch }: { branch: Branch }) {
  const { client } = useApi();
  const invalidate = useInvalidate();
  return (
    <>
      <PageTitle action={<OrdersSwitch branch={branch} />}>{branch.name}</PageTitle>
      <Section
        title="Opening hours"
        hint="India time. If closing is earlier than opening, it counts as the next day. For all day, use 00:00 to 00:00."
      >
        <HoursEditor branch={branch} />
      </Section>
      <Section title="Closed dates" hint="Holidays and days off. The branch won’t open on these.">
        <HolidayEditor branch={branch} />
      </Section>
      <Section
        title="Sold out here"
        hint="Switch off what this branch has run out of. Other branches aren’t affected."
      >
        <Stock branch={branch} />
      </Section>
      <Section title="Address and delivery">
        <BranchForm
          branch={branch}
          submitLabel="Save branch"
          onSave={async (input) => {
            await client.updateBranch(branch.id, input);
            await invalidate('branches');
          }}
        />
      </Section>
      <Section title="Remove branch">
        <RemoveBranch branch={branch} />
      </Section>
    </>
  );
}

function Stock({ branch }: { branch: Branch }) {
  const query = useMenu();
  return (
    <QueryView query={query} loadingLabel="Loading menu">
      {(menu) => {
        const items = menu.flatMap((category) => category.items);
        if (items.length === 0) {
          return (
            <>
              <p>Your menu is empty.</p>
              <ButtonLink variant="link" href="/menu">
                Add food items
              </ButtonLink>
            </>
          );
        }
        return (
          <ul className="max-w-2xl divide-y divide-border border-y border-border">
            {items.map((item) => (
              <StockRow key={item.id} branch={branch} item={item} />
            ))}
          </ul>
        );
      }}
    </QueryView>
  );
}

function StockRow({ branch, item }: { branch: Branch; item: MenuItem }) {
  const { client } = useApi();
  const invalidate = useInvalidate();
  const { run, pending, error } = useAction();
  const inStock = !branch.unavailableItemIds.includes(item.id);
  return (
    <li className="py-1.5">
      <div className="flex items-center justify-between gap-4">
        <span className="flex min-w-0 items-center gap-2.5">
          <FoodMark type={item.foodType} />
          {item.name}
        </span>
        {item.isAvailable ? (
          <Switch
            checked={inStock}
            label={`${item.name} available at ${branch.name}`}
            text={inStock ? 'Available' : 'Sold out'}
            disabled={pending}
            onChange={(next) =>
              run(async () => {
                await client.setBranchAvailability(branch.id, item.id, next);
                await invalidate('branches');
              })
            }
          />
        ) : (
          <span className="flex min-h-11 items-center text-muted-foreground">
            Off at all branches
          </span>
        )}
      </div>
      <ActionError message={error} />
    </li>
  );
}

function RemoveBranch({ branch }: { branch: Branch }) {
  const { client } = useApi();
  const invalidate = useInvalidate();
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const { run, pending, error } = useAction();

  const remove = () =>
    run(async () => {
      await client.removeBranch(branch.id);
      router.replace('/branches');
      await invalidate('branches', 'restaurant');
    });

  return (
    <>
      <Button variant="outline" onClick={() => setConfirming(true)}>
        Remove {branch.name}
      </Button>
      {confirming && (
        <Dialog title={`Remove ${branch.name}?`} onClose={() => setConfirming(false)}>
          {(close) => (
            <>
              <p className="mt-3">
                Customers won’t see it any more, and you can’t bring it back. To stop orders for a
                while, pause the branch instead.
              </p>
              <ActionError message={error} />
              <div className="mt-6 flex items-center gap-6">
                <Button onClick={remove} disabled={pending}>
                  {pending ? 'Removing' : 'Remove branch'}
                </Button>
                <Button variant="link" onClick={close} disabled={pending}>
                  Keep it
                </Button>
              </div>
            </>
          )}
        </Dialog>
      )}
    </>
  );
}
