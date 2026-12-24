'use client';

import { useApi, useAuth } from '@tastora/api-client/react';
import { loginSchema } from '@tastora/schemas';
import { useState } from 'react';
import { Button, ButtonLink } from '../components/button';
import { ProblemNotice } from '../components/problem-notice';
import { TextField } from '../components/text-field';
import { useForm } from '../use-form';
import { PasswordField } from './password-field';
import { PhoneCodeForm } from './phone-code-form';

type Method = 'phone' | 'email';

export function SignInForm({
  firstMethod = 'phone',
  canRegister = true,
}: {
  firstMethod?: Method;
  canRegister?: boolean;
}) {
  const { client } = useApi();
  const { setUser } = useAuth();
  const [method, setMethod] = useState(firstMethod);

  return (
    <>
      {method === 'phone' ? (
        <PhoneCodeForm
          submitLabel="Sign in"
          onVerified={async (input) => setUser(await client.verifyOtp(input))}
        />
      ) : (
        <EmailForm />
      )}
      <div className="mt-6 flex flex-col items-start border-t border-border pt-4">
        <Button variant="link" onClick={() => setMethod(method === 'phone' ? 'email' : 'phone')}>
          {method === 'phone' ? 'Use email and password' : 'Use a code sent to your phone'}
        </Button>
        {canRegister && (
          <ButtonLink variant="link" href="/register">
            Create an account with email
          </ButtonLink>
        )}
      </div>
    </>
  );
}

function EmailForm() {
  const { client } = useApi();
  const { setUser } = useAuth();
  const form = useForm({
    schema: loginSchema,
    initial: { email: '', password: '' },
    onSubmit: async (input) => setUser(await client.login(input)),
  });
  return (
    <form {...form.formProps} className="space-y-5">
      {form.formError && <ProblemNotice message={form.formError} />}
      <TextField label="Email" type="email" autoComplete="username" {...form.field('email')} />
      <PasswordField label="Password" autoComplete="current-password" {...form.field('password')} />
      <Button type="submit" className="w-full" disabled={form.pending}>
        {form.pending ? 'Signing in' : 'Sign in'}
      </Button>
    </form>
  );
}
