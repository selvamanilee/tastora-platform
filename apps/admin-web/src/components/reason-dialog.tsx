'use client';

import { reasonSchema } from '@tastora/schemas';
import { Button, Dialog, ProblemNotice, TextArea, useForm } from '@tastora/ui';

/** Asks why before doing something the owner will want explained. */
export function ReasonDialog({
  title,
  hint,
  submitLabel,
  onSubmit,
  onClose,
}: {
  title: string;
  hint: string;
  submitLabel: string;
  onSubmit: (reason: string) => Promise<unknown>;
  onClose: () => void;
}) {
  return (
    <Dialog title={title} onClose={onClose}>
      {(close) => <ReasonForm {...{ hint, submitLabel, onSubmit }} onDone={close} />}
    </Dialog>
  );
}

function ReasonForm({
  hint,
  submitLabel,
  onSubmit,
  onDone,
}: {
  hint: string;
  submitLabel: string;
  onSubmit: (reason: string) => Promise<unknown>;
  onDone: () => void;
}) {
  const form = useForm({
    schema: reasonSchema,
    initial: { reason: '' },
    onSubmit: async ({ reason }) => {
      await onSubmit(reason);
      onDone();
    },
  });
  return (
    <form {...form.formProps} className="mt-5 space-y-5">
      {form.formError && <ProblemNotice message={form.formError} />}
      <TextArea label="Reason" hint={hint} {...form.field('reason')} />
      <div className="flex items-center gap-6">
        <Button type="submit" disabled={form.pending}>
          {form.pending ? 'Saving' : submitLabel}
        </Button>
        <Button variant="link" onClick={onDone} disabled={form.pending}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
