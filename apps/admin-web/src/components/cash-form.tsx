'use client';

import { useApi, useInvalidate, usePaymentSettings } from '@tastora/api-client/react';
import { parseRupees, paymentSettingsSchema, toRupeeText } from '@tastora/schemas';
import type { PaymentSettings } from '@tastora/types';
import { Button, ProblemNotice, QueryView, Switch, TextField, useForm } from '@tastora/ui';
import { useState } from 'react';
import { toNumber } from './format';

/** Who may pay in cash. */
export function CashForm() {
  return (
    <QueryView query={usePaymentSettings()} loadingLabel="Loading cash settings">
      {(settings) => <Fields settings={settings} />}
    </QueryView>
  );
}

function Fields({ settings }: { settings: PaymentSettings }) {
  const { client } = useApi();
  const invalidate = useInvalidate();
  const [saved, setSaved] = useState(false);
  const form = useForm({
    schema: paymentSettingsSchema,
    initial: {
      isCashEnabled: settings.isCashEnabled,
      cashMaxPaise: toRupeeText(settings.cashMaxPaise),
      cashAfterPaidOrders: String(settings.cashAfterPaidOrders),
    },
    prepare: (values) => ({
      isCashEnabled: values.isCashEnabled,
      cashMaxPaise: parseRupees(values.cashMaxPaise),
      cashAfterPaidOrders: toNumber(values.cashAfterPaidOrders),
    }),
    onSubmit: async (input) => {
      setSaved(false);
      await client.updatePaymentSettings(input);
      await invalidate('admin-payment-settings');
      setSaved(true);
    },
  });
  const { isCashEnabled } = form.values;

  return (
    <form {...form.formProps} className="max-w-2xl space-y-6">
      {form.formError && <ProblemNotice message={form.formError} />}
      <Switch
        checked={isCashEnabled}
        label="Accept cash on delivery"
        text={isCashEnabled ? 'Accepting cash' : 'Not accepting cash'}
        onChange={(value) => form.setValue('isCashEnabled', value)}
      />
      <div className="grid items-start gap-6 sm:grid-cols-2">
        <TextField
          label="Largest order in cash"
          prefix="₹"
          inputMode="decimal"
          {...form.field('cashMaxPaise')}
        />
        <TextField
          label="Orders paid online first"
          hint="How many a customer needs before cash. Enter 0 to let everyone."
          inputMode="numeric"
          {...form.field('cashAfterPaidOrders')}
        />
      </div>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <Button type="submit" disabled={form.pending}>
          {form.pending ? 'Saving' : 'Save cash settings'}
        </Button>
        <span role="status">{saved && 'Cash settings saved'}</span>
      </div>
    </form>
  );
}
