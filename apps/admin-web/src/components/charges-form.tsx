'use client';

import { useApi, useCharges, useInvalidate } from '@tastora/api-client/react';
import { chargesSchema, parseRupees, toRupeeText } from '@tastora/schemas';
import type { Charges } from '@tastora/types';
import { Button, ProblemNotice, QueryView, TextField, useForm } from '@tastora/ui';
import { useState } from 'react';
import { toNumber } from './format';

export function ChargesForm() {
  return (
    <QueryView query={useCharges()} loadingLabel="Loading charges">
      {(charges) => <Fields charges={charges} />}
    </QueryView>
  );
}

/** 5.25 (%) is 525 basis points. More than two decimals stays a fraction, which is refused. */
const toBasisPoints = (text: string) => {
  const percent = toNumber(text);
  return percent === null ? null : Number((percent * 100).toFixed(4));
};

function Fields({ charges }: { charges: Charges }) {
  const { client } = useApi();
  const invalidate = useInvalidate();
  const [saved, setSaved] = useState(false);
  const form = useForm({
    schema: chargesSchema,
    initial: {
      deliveryBasePaise: toRupeeText(charges.deliveryBasePaise),
      deliveryIncludedMeters: String(charges.deliveryIncludedMeters / 1000),
      deliveryPerKmPaise: toRupeeText(charges.deliveryPerKmPaise),
      platformFeePaise: toRupeeText(charges.platformFeePaise),
      foodTaxBasisPoints: String(charges.foodTaxBasisPoints / 100),
      serviceTaxBasisPoints: String(charges.serviceTaxBasisPoints / 100),
    },
    prepare: (values) => {
      const km = toNumber(values.deliveryIncludedMeters);
      return {
        deliveryBasePaise: parseRupees(values.deliveryBasePaise),
        deliveryIncludedMeters: km === null ? null : Math.round(km * 1000),
        deliveryPerKmPaise: parseRupees(values.deliveryPerKmPaise),
        platformFeePaise: parseRupees(values.platformFeePaise),
        foodTaxBasisPoints: toBasisPoints(values.foodTaxBasisPoints),
        serviceTaxBasisPoints: toBasisPoints(values.serviceTaxBasisPoints),
      };
    },
    onSubmit: async (input) => {
      setSaved(false);
      await client.updateCharges(input);
      await invalidate('admin-charges');
      setSaved(true);
    },
  });
  const percent = <span className="pr-3.5 text-muted-foreground">%</span>;

  return (
    <form {...form.formProps} className="max-w-2xl space-y-9">
      <p>Changes apply to orders placed from now on. Earlier orders keep what they were charged.</p>
      {form.formError && <ProblemNotice message={form.formError} />}
      <fieldset>
        <legend className="text-2xl font-bold">Fees</legend>
        <div className="mt-4 grid items-start gap-6 sm:grid-cols-2">
          <TextField
            label="Delivery fee"
            prefix="₹"
            inputMode="decimal"
            {...form.field('deliveryBasePaise')}
          />
          <TextField
            label="Distance the fee covers"
            inputMode="decimal"
            action={<span className="pr-3.5 text-muted-foreground">km</span>}
            {...form.field('deliveryIncludedMeters')}
          />
          <TextField
            label="For each further km"
            hint="Each kilometre started counts in full."
            prefix="₹"
            inputMode="decimal"
            {...form.field('deliveryPerKmPaise')}
          />
          <TextField
            label="Platform fee"
            prefix="₹"
            inputMode="decimal"
            {...form.field('platformFeePaise')}
          />
        </div>
      </fieldset>
      <fieldset>
        <legend className="text-2xl font-bold">Tax</legend>
        <p className="mt-1 text-muted-foreground">Check these rates with your tax adviser.</p>
        <div className="mt-4 grid items-start gap-6 sm:grid-cols-2">
          <TextField
            label="On food and packaging"
            inputMode="decimal"
            action={percent}
            {...form.field('foodTaxBasisPoints')}
          />
          <TextField
            label="On delivery and platform fees"
            inputMode="decimal"
            action={percent}
            {...form.field('serviceTaxBasisPoints')}
          />
        </div>
      </fieldset>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <Button type="submit" disabled={form.pending}>
          {form.pending ? 'Saving' : 'Save charges'}
        </Button>
        <span role="status">{saved && 'Charges saved'}</span>
      </div>
    </form>
  );
}
