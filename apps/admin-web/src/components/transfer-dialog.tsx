'use client';

import { useApi, useInvalidate } from '@tastora/api-client/react';
import { formatPaise, parseRupees, toRupeeText, transferInputSchema } from '@tastora/schemas';
import type { TransferKind } from '@tastora/types';
import { Button, Dialog, ProblemNotice, SelectField, TextField, useForm } from '@tastora/ui';
import { useState } from 'react';

interface Props {
  partner: { id: string; name: string; balancePaise: number };
}

/** Who owes whom, in words. */
export const describeBalance = (paise: number): string =>
  paise > 0
    ? `Tastora owes them ${formatPaise(paise)}`
    : paise < 0
      ? `They owe Tastora ${formatPaise(-paise)}`
      : 'Nobody owes anything';

/** Records money that went between Tastora and a delivery partner. */
export function TransferDialog({ partner, onClose }: Props & { onClose: () => void }) {
  return (
    <Dialog title={`Record a payment with ${partner.name}`} onClose={onClose}>
      {(close) => <Form partner={partner} onDone={close} />}
    </Dialog>
  );
}

function Form({ partner, onDone }: Props & { onDone: () => void }) {
  const { client } = useApi();
  const invalidate = useInvalidate();
  // One id for as long as the form is open, so that pressing the button again counts once.
  const [id] = useState(() => crypto.randomUUID());
  const { balancePaise } = partner;
  const form = useForm({
    schema: transferInputSchema,
    initial: {
      kind: (balancePaise < 0 ? 'cash_in' : 'paid_out') as TransferKind,
      amountPaise: balancePaise === 0 ? '' : toRupeeText(Math.abs(balancePaise)),
      reference: '',
    },
    prepare: (values) => ({ ...values, id, amountPaise: parseRupees(values.amountPaise) }),
    onSubmit: async (input) => {
      await client.recordTransfer(partner.id, input);
      await invalidate('admin-partner-balances', 'admin-delivery-partners');
      onDone();
    },
  });
  return (
    <form {...form.formProps} className="mt-4 space-y-5">
      <p>{describeBalance(balancePaise)}. Record a payment once the money has moved.</p>
      {form.formError && <ProblemNotice message={form.formError} />}
      <SelectField label="Which way?" {...form.field('kind')}>
        <option value="paid_out">Tastora paid the partner</option>
        <option value="cash_in">The partner handed over cash</option>
      </SelectField>
      <TextField label="Amount" prefix="₹" inputMode="decimal" {...form.field('amountPaise')} />
      <TextField
        label="Reference"
        hint="From the bank, or the number of the cash receipt"
        autoComplete="off"
        {...form.field('reference')}
      />
      <div className="flex items-center gap-6">
        <Button type="submit" disabled={form.pending}>
          {form.pending ? 'Saving' : 'Save payment'}
        </Button>
        <Button variant="link" onClick={onDone} disabled={form.pending}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
