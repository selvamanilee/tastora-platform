'use client';

import { useApi, useInvalidate } from '@tastora/api-client/react';
import { adjustmentInputSchema, formatPaise, parseRupees, toRupeeText } from '@tastora/schemas';
import type { AdminOrder } from '@tastora/types';
import {
  Button,
  Dialog,
  ProblemNotice,
  SelectField,
  TextArea,
  TextField,
  useForm,
} from '@tastora/ui';
import { useState } from 'react';

interface Props {
  restaurant: { id: string; name: string };
  order?: Pick<AdminOrder, 'id' | 'status' | 'bill'>;
}

/** Gives a restaurant money, or takes some back, in its next settlement. */
export function AdjustmentDialog({ onClose, ...props }: Props & { onClose: () => void }) {
  return (
    <Dialog title={`Adjust what ${props.restaurant.name} earns`} onClose={onClose}>
      {(close) => <Form {...props} onDone={close} />}
    </Dialog>
  );
}

function Form({ restaurant, order, onDone }: Props & { onDone: () => void }) {
  const { client } = useApi();
  const invalidate = useInvalidate();
  // One id for as long as the form is open, so that pressing the button again counts once.
  const [id] = useState(() => crypto.randomUUID());
  // The kitchen cooked it and earned nothing.
  const wasWasted = order?.status === 'undelivered';
  const foodPaise = order ? order.bill.subtotalPaise + order.bill.packagingFeePaise : 0;
  const form = useForm({
    schema: adjustmentInputSchema,
    initial: {
      direction: 'pay',
      amountPaise: wasWasted ? toRupeeText(foodPaise) : '',
      note: '',
    },
    prepare: ({ direction, amountPaise, note }) => {
      const paise = parseRupees(amountPaise);
      return {
        id,
        orderId: order?.id ?? null,
        amountPaise: paise === undefined || direction === 'pay' ? paise : -paise,
        note,
      };
    },
    onSubmit: async (input) => {
      await client.adjustRestaurant(restaurant.id, input);
      await invalidate('admin-orders', 'admin-settlements');
      onDone();
    },
  });
  return (
    <form {...form.formProps} className="mt-4 space-y-5">
      <p>
        It goes into the restaurant’s first settlement that covers today.
        {wasWasted &&
          ` The food and packaging of this order were worth ${formatPaise(foodPaise)}, before commission.`}
      </p>
      {form.formError && <ProblemNotice message={form.formError} />}
      <SelectField label="Which way?" {...form.field('direction')}>
        <option value="pay">Tastora pays the restaurant more</option>
        <option value="take">Tastora pays the restaurant less</option>
      </SelectField>
      <TextField label="Amount" prefix="₹" inputMode="decimal" {...form.field('amountPaise')} />
      <TextArea label="Why?" hint="The restaurant sees this." {...form.field('note')} />
      <div className="flex items-center gap-6">
        <Button type="submit" disabled={form.pending}>
          {form.pending ? 'Saving' : 'Save adjustment'}
        </Button>
        <Button variant="link" onClick={onDone} disabled={form.pending}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
