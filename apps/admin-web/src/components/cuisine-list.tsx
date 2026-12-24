'use client';

import { useAction, useAdminCuisines, useApi, useInvalidate } from '@tastora/api-client/react';
import { createCuisineSchema } from '@tastora/schemas';
import type { AdminCuisine } from '@tastora/types';
import { Button, Dialog, ProblemNotice, QueryView, Switch, TextField, useForm } from '@tastora/ui';
import { useState } from 'react';

const ORDER_STEP = 10;

export function CuisineList() {
  const { client } = useApi();
  const invalidate = useInvalidate();
  const query = useAdminCuisines();
  const { run, pending, error } = useAction();
  // `undefined` is closed, and `null` adds a new one.
  const [editing, setEditing] = useState<AdminCuisine | null>();

  const update = (work: () => Promise<unknown>) =>
    run(async () => {
      try {
        await work();
      } finally {
        await invalidate('admin-cuisines');
      }
    });

  /** Renumbers the list, sending only what changed. */
  const move = (cuisines: AdminCuisine[], from: number, to: number) => {
    const next = cuisines.filter((_, i) => i !== from);
    next.splice(to, 0, cuisines[from]!);
    void update(async () => {
      for (const [index, cuisine] of next.entries()) {
        const sortOrder = (index + 1) * ORDER_STEP;
        if (cuisine.sortOrder !== sortOrder) await client.updateCuisine(cuisine.id, { sortOrder });
      }
    });
  };

  return (
    <div className="max-w-3xl">
      <p className="mb-6">
        Customers browse by these, in this order. Restaurants choose from the ones that are shown.
      </p>
      <Button onClick={() => setEditing(null)}>Add a cuisine</Button>
      {error && (
        <div className="mt-6">
          <ProblemNotice message={error} />
        </div>
      )}
      <div className="mt-6">
        <QueryView query={query} loadingLabel="Loading cuisines">
          {(cuisines) =>
            cuisines.length === 0 ? (
              <p>No cuisines yet.</p>
            ) : (
              <ul className="divide-y divide-border border-y border-border">
                {cuisines.map((cuisine, index) => (
                  <li
                    key={cuisine.id}
                    className="flex flex-wrap items-center justify-between gap-x-6 py-1.5"
                  >
                    <span className="min-w-36 flex-1 font-semibold">{cuisine.name}</span>
                    <div className="flex flex-wrap items-center gap-x-5">
                      <Button
                        variant="link"
                        disabled={pending || index === 0}
                        aria-label={`Move ${cuisine.name} up`}
                        onClick={() => move(cuisines, index, index - 1)}
                      >
                        Up
                      </Button>
                      <Button
                        variant="link"
                        disabled={pending || index === cuisines.length - 1}
                        aria-label={`Move ${cuisine.name} down`}
                        onClick={() => move(cuisines, index, index + 1)}
                      >
                        Down
                      </Button>
                      <Button
                        variant="link"
                        disabled={pending}
                        aria-label={`Rename ${cuisine.name}`}
                        onClick={() => setEditing(cuisine)}
                      >
                        Rename
                      </Button>
                      <Switch
                        checked={cuisine.isActive}
                        label={`Show ${cuisine.name}`}
                        text={cuisine.isActive ? 'Shown' : 'Hidden'}
                        disabled={pending}
                        onChange={(isActive) =>
                          update(() => client.updateCuisine(cuisine.id, { isActive }))
                        }
                      />
                    </div>
                  </li>
                ))}
              </ul>
            )
          }
        </QueryView>
      </div>
      {editing !== undefined && (
        <Dialog
          title={editing ? `Rename ${editing.name}` : 'Add a cuisine'}
          onClose={() => setEditing(undefined)}
        >
          {(close) => <CuisineForm cuisine={editing} onDone={close} />}
        </Dialog>
      )}
    </div>
  );
}

function CuisineForm({ cuisine, onDone }: { cuisine: AdminCuisine | null; onDone: () => void }) {
  const { client } = useApi();
  const invalidate = useInvalidate();
  const form = useForm({
    schema: createCuisineSchema,
    initial: { name: cuisine?.name ?? '' },
    errorFields: { CUISINE_EXISTS: 'name' },
    onSubmit: async (input) => {
      if (cuisine) await client.updateCuisine(cuisine.id, input);
      else await client.createCuisine(input);
      await invalidate('admin-cuisines');
      onDone();
    },
  });
  return (
    <form {...form.formProps} className="mt-5 space-y-5">
      {form.formError && <ProblemNotice message={form.formError} />}
      <TextField label="Cuisine name" {...form.field('name')} />
      <div className="flex items-center gap-6">
        <Button type="submit" disabled={form.pending}>
          {form.pending ? 'Saving' : 'Save cuisine'}
        </Button>
        <Button variant="link" onClick={onDone} disabled={form.pending}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
