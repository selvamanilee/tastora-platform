'use client';

import { useCommissionSettings, useRestaurantRates } from '@tastora/api-client/admin';
import { useApi, useInvalidate } from '@tastora/api-client/react';
import { commissionSettingsSchema, restaurantRateInputSchema } from '@tastora/schemas';
import type { CommissionSettings, RestaurantRate } from '@tastora/types';
import { Button, Dialog, ProblemNotice, QueryView, Section, TextField, useForm } from '@tastora/ui';
import { useState } from 'react';
import { DataTable, Filters, SearchField } from './data-table';
import { formatPercent, toBasisPoints } from './format';
import { useTable } from './use-table';

const percent = <span className="pr-3.5 text-muted-foreground">%</span>;

export function CommissionRates() {
  return (
    <>
      <p className="mb-6 max-w-2xl">
        Tastora takes commission on the price of the food, before any coupon. Packaging goes to the
        restaurant in full. A change applies to orders placed from now on.
      </p>
      <QueryView query={useCommissionSettings()} loadingLabel="Loading the usual rate">
        {(settings) => <UsualRate settings={settings} />}
      </QueryView>
      <Section title="Restaurants">
        <RestaurantRates />
      </Section>
    </>
  );
}

function UsualRate({ settings }: { settings: CommissionSettings }) {
  const { client } = useApi();
  const invalidate = useInvalidate();
  const [saved, setSaved] = useState(false);
  const form = useForm({
    schema: commissionSettingsSchema,
    initial: { basisPoints: String(settings.basisPoints / 100) },
    prepare: ({ basisPoints }) => ({ basisPoints: toBasisPoints(basisPoints) }),
    onSubmit: async (input) => {
      setSaved(false);
      await client.updateCommissionSettings(input);
      await invalidate('admin-commission');
      setSaved(true);
    },
  });
  return (
    <form {...form.formProps} className="space-y-5">
      {form.formError && <ProblemNotice message={form.formError} />}
      <TextField
        label="Usual rate"
        hint="For every restaurant without its own"
        inputMode="decimal"
        action={percent}
        className="max-w-xs"
        {...form.field('basisPoints')}
      />
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <Button type="submit" disabled={form.pending}>
          {form.pending ? 'Saving' : 'Save usual rate'}
        </Button>
        <span role="status">{saved && 'Usual rate saved'}</span>
      </div>
    </form>
  );
}

function RestaurantRates() {
  const table = useTable({});
  const [changing, setChanging] = useState<RestaurantRate>();
  return (
    <>
      <Filters>
        <SearchField hint="Restaurant" {...table} />
      </Filters>
      <DataTable
        query={useRestaurantRates(table.query)}
        getKey={({ id }) => id}
        columns={[
          { heading: 'Restaurant', cell: ({ name }) => <strong>{name}</strong> },
          {
            heading: 'Commission',
            isNumber: true,
            cell: ({ basisPoints }) =>
              basisPoints === null ? 'Usual rate' : formatPercent(basisPoints),
          },
          {
            heading: 'Actions',
            hideHeading: true,
            isNumber: true,
            cell: (rate) => (
              <Button
                variant="link"
                className="min-h-0"
                aria-label={`Change the rate of ${rate.name}`}
                onClick={() => setChanging(rate)}
              >
                Change
              </Button>
            ),
          },
        ]}
        noun="restaurant"
        empty={table.isNarrowed ? 'No restaurants match.' : 'No restaurant is approved yet.'}
        page={table.page}
        onPage={table.setPage}
        className="min-w-[26rem] max-w-3xl"
      />
      {changing && (
        <Dialog title={`Commission from ${changing.name}`} onClose={() => setChanging(undefined)}>
          {(close) => <RateForm rate={changing} onDone={close} />}
        </Dialog>
      )}
    </>
  );
}

function RateForm({ rate, onDone }: { rate: RestaurantRate; onDone: () => void }) {
  const { client } = useApi();
  const invalidate = useInvalidate();
  const form = useForm({
    schema: restaurantRateInputSchema,
    initial: { basisPoints: rate.basisPoints === null ? '' : String(rate.basisPoints / 100) },
    prepare: ({ basisPoints }) => ({ basisPoints: toBasisPoints(basisPoints) }),
    onSubmit: async (input) => {
      await client.setRestaurantRate(rate.id, input);
      await invalidate('admin-commission');
      onDone();
    },
  });
  return (
    <form {...form.formProps} className="mt-5 space-y-5">
      {form.formError && <ProblemNotice message={form.formError} />}
      <TextField
        label="Its own rate"
        hint="Leave empty for the usual rate"
        inputMode="decimal"
        action={percent}
        {...form.field('basisPoints')}
      />
      <div className="flex items-center gap-6">
        <Button type="submit" disabled={form.pending}>
          {form.pending ? 'Saving' : 'Save rate'}
        </Button>
        <Button variant="link" onClick={onDone} disabled={form.pending}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
