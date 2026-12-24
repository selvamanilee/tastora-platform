'use client';

import { useAdminSettlement } from '@tastora/api-client/admin';
import { useApi, useInvalidate } from '@tastora/api-client/react';
import { formatPaise, paySettlementSchema } from '@tastora/schemas';
import type { Settlement } from '@tastora/types';
import {
  Button,
  Dialog,
  ProblemNotice,
  QueryView,
  SettlementContents,
  SettlementTag,
  TextField,
  useCan,
  useForm,
} from '@tastora/ui';
import { useState } from 'react';
import { formatDate, formatDay } from './format';
import { ReasonDialog } from './reason-dialog';

export function SettlementDetails({ id }: { id: string }) {
  return (
    <QueryView query={useAdminSettlement(id)} loadingLabel="Loading settlement">
      {(settlement) => <Details settlement={settlement} />}
    </QueryView>
  );
}

function Details({ settlement }: { settlement: Settlement }) {
  const { client } = useApi();
  const invalidate = useInvalidate();
  const canManage = useCan()('settlements:manage');
  const [open, setOpen] = useState<'pay' | 'cancel'>();
  const { id, status, closedAt } = settlement;
  return (
    <>
      <SettlementTag status={status} />
      <h1 className="display-type mt-3 text-4xl">
        {formatPaise(settlement.amountPaise)} to {settlement.restaurantName}
      </h1>
      <p className="mt-2 text-muted-foreground">
        Orders up to {formatDay(settlement.until)}, prepared {formatDate(settlement.createdAt)}
      </p>
      {status === 'paid' && closedAt && (
        <p className="mt-2 text-lg">
          Paid {formatDate(closedAt)}, bank reference {settlement.reference}
        </p>
      )}
      {status === 'cancelled' && (
        <p className="mt-2 text-lg">Its orders went back to the ones that wait to be settled.</p>
      )}
      {canManage && status === 'pending' && (
        <div className="mt-6 flex flex-wrap gap-4">
          <Button onClick={() => setOpen('pay')}>Mark as paid</Button>
          <Button variant="outline" onClick={() => setOpen('cancel')}>
            Cancel settlement
          </Button>
        </div>
      )}
      <SettlementContents settlement={settlement} />
      {open === 'pay' && (
        <Dialog title="Mark this settlement as paid" onClose={() => setOpen(undefined)}>
          {(close) => <PayForm settlement={settlement} onDone={close} />}
        </Dialog>
      )}
      {open === 'cancel' && (
        <ReasonDialog
          title="Cancel this settlement?"
          hint="For staff. Its orders wait for another settlement."
          submitLabel="Cancel settlement"
          onSubmit={async (reason) => {
            await client.cancelSettlement(id, { reason });
            await invalidate('admin-settlements', 'admin-commission', 'admin-dashboard');
          }}
          onClose={() => setOpen(undefined)}
        />
      )}
    </>
  );
}

function PayForm({ settlement, onDone }: { settlement: Settlement; onDone: () => void }) {
  const { client } = useApi();
  const invalidate = useInvalidate();
  const form = useForm({
    schema: paySettlementSchema,
    initial: { reference: '' },
    onSubmit: async (input) => {
      await client.paySettlement(settlement.id, input);
      await invalidate('admin-settlements', 'admin-dashboard');
      onDone();
    },
  });
  return (
    <form {...form.formProps} className="mt-4 space-y-5">
      <p>
        Send {formatPaise(settlement.amountPaise)} from your bank first. Tastora doesn’t move the
        money itself, and this can’t be undone.
      </p>
      {form.formError && <ProblemNotice message={form.formError} />}
      <TextField
        label="Bank reference"
        hint="Such as the UTR. The restaurant sees it."
        autoComplete="off"
        {...form.field('reference')}
      />
      <div className="flex items-center gap-6">
        <Button type="submit" disabled={form.pending}>
          {form.pending ? 'Saving' : 'Mark as paid'}
        </Button>
        <Button variant="link" onClick={onDone} disabled={form.pending}>
          Go back
        </Button>
      </div>
    </form>
  );
}
