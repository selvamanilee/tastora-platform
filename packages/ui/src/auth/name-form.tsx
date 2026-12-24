'use client';

import { useApi, useAuth } from '@tastora/api-client/react';
import { updateProfileSchema } from '@tastora/schemas';
import { useState } from 'react';
import { Button } from '../components/button';
import { ProblemNotice } from '../components/problem-notice';
import { TextField } from '../components/text-field';
import { useForm } from '../use-form';

export function NameForm({
  initialName = '',
  submitLabel,
  onSkip,
}: {
  initialName?: string;
  submitLabel: string;
  onSkip?: () => void;
}) {
  const { client } = useApi();
  const { setUser } = useAuth();
  const [saved, setSaved] = useState(false);
  const form = useForm({
    schema: updateProfileSchema,
    initial: { name: initialName },
    onSubmit: async (input) => {
      setSaved(false);
      setUser(await client.updateProfile(input));
      setSaved(true);
    },
  });

  return (
    <form {...form.formProps} className="space-y-5">
      {form.formError && <ProblemNotice message={form.formError} />}
      <TextField
        label="Name"
        hint="Restaurants and delivery partners see this with your order."
        autoComplete="name"
        {...form.field('name')}
      />
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <Button type="submit" disabled={form.pending}>
          {form.pending ? 'Saving' : submitLabel}
        </Button>
        {onSkip && (
          <Button variant="link" onClick={onSkip}>
            Not now
          </Button>
        )}
        <span role="status">{saved && 'Name saved'}</span>
      </div>
    </form>
  );
}
