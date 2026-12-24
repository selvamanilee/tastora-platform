'use client';

import { useApi, useAuth } from '@tastora/api-client/react';
import { registerSchema } from '@tastora/schemas';
import { Button, ButtonLink } from '../components/button';
import { ProblemNotice } from '../components/problem-notice';
import { TextField } from '../components/text-field';
import { useForm } from '../use-form';
import { PasswordField } from './password-field';

export function RegisterForm() {
  const { client } = useApi();
  const { setUser } = useAuth();
  const form = useForm({
    schema: registerSchema,
    initial: { name: '', email: '', password: '' },
    onSubmit: async (input) => setUser(await client.register(input)),
    errorFields: { EMAIL_TAKEN: 'email' },
  });

  return (
    <>
      <form {...form.formProps} className="space-y-5">
        {form.formError && <ProblemNotice message={form.formError} />}
        <TextField label="Name" autoComplete="name" {...form.field('name')} />
        <TextField label="Email" type="email" autoComplete="username" {...form.field('email')} />
        <PasswordField
          label="Password"
          hint="At least 10 characters. A few unrelated words work well."
          autoComplete="new-password"
          {...form.field('password')}
        />
        <Button type="submit" className="w-full" disabled={form.pending}>
          {form.pending ? 'Creating account' : 'Create account'}
        </Button>
      </form>
      <div className="mt-6 border-t border-border pt-4">
        <ButtonLink variant="link" href="/sign-in">
          Sign in to an existing account
        </ButtonLink>
      </div>
    </>
  );
}
