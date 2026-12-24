'use client';

import { useApi, useDeliveryPay, useInvalidate } from '@tastora/api-client/react';
import { deliveryPaySchema, parseRupees, toRupeeText } from '@tastora/schemas';
import type { DeliveryPay } from '@tastora/types';
import { Button, ProblemNotice, QueryView, TextField, useForm } from '@tastora/ui';
import { useState } from 'react';
import { toNumber } from './format';

export function DeliveryPayForm() {
  return (
    <QueryView query={useDeliveryPay()} loadingLabel="Loading pay">
      {(pay) => <Fields pay={pay} />}
    </QueryView>
  );
}

function Fields({ pay }: { pay: DeliveryPay }) {
  const { client } = useApi();
  const invalidate = useInvalidate();
  const [saved, setSaved] = useState(false);
  const form = useForm({
    schema: deliveryPaySchema,
    initial: {
      payBasePaise: toRupeeText(pay.payBasePaise),
      payIncludedMeters: String(pay.payIncludedMeters / 1000),
      payPerKmPaise: toRupeeText(pay.payPerKmPaise),
    },
    prepare: (values) => {
      const km = toNumber(values.payIncludedMeters);
      return {
        payBasePaise: parseRupees(values.payBasePaise),
        payIncludedMeters: km === null ? null : Math.round(km * 1000),
        payPerKmPaise: parseRupees(values.payPerKmPaise),
      };
    },
    onSubmit: async (input) => {
      setSaved(false);
      await client.updateDeliveryPay(input);
      await invalidate('admin-delivery-pay');
      setSaved(true);
    },
  });

  return (
    <form {...form.formProps} className="max-w-2xl space-y-6">
      <p>
        Partners see what a trip pays before they accept it. Changes apply to offers made from now
        on.
      </p>
      {form.formError && <ProblemNotice message={form.formError} />}
      <div className="grid items-start gap-6 sm:grid-cols-2">
        <TextField
          label="Pay for a trip"
          prefix="₹"
          inputMode="decimal"
          {...form.field('payBasePaise')}
        />
        <TextField
          label="Distance it covers"
          hint="From the restaurant to the customer."
          inputMode="decimal"
          action={<span className="pr-3.5 text-muted-foreground">km</span>}
          {...form.field('payIncludedMeters')}
        />
        <TextField
          label="More for each further km"
          hint="Each kilometre started counts in full."
          prefix="₹"
          inputMode="decimal"
          {...form.field('payPerKmPaise')}
        />
      </div>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <Button type="submit" disabled={form.pending}>
          {form.pending ? 'Saving' : 'Save pay'}
        </Button>
        <span role="status">{saved && 'Pay saved'}</span>
      </div>
    </form>
  );
}
