'use client';

import { useApi } from '@tastora/api-client/react';
import { sendOtpSchema, type VerifyOtpInput } from '@tastora/schemas';
import { useState } from 'react';
import { Button } from '../components/button';
import { ProblemNotice } from '../components/problem-notice';
import { TextField } from '../components/text-field';
import { useForm } from '../use-form';
import { CodeStep, resendTime } from './code-step';

/** Proves that someone owns a phone: asks for the number, then for the code sent to it. */
export function PhoneCodeForm({
  submitLabel,
  onVerified,
}: {
  submitLabel: string;
  /** Sends the number and code to the API. Throw an ApiError to show it. */
  onVerified: (input: VerifyOtpInput) => Promise<void>;
}) {
  const [sent, setSent] = useState<{ phone: string; resendAt: number }>();
  const { client } = useApi();

  const sendCode = async (phone: string) => {
    setSent({ phone, resendAt: resendTime(await client.sendOtp({ phone })) });
  };

  return sent ? (
    <CodeStep
      sentTo={formatPhone(sent.phone)}
      changeLabel="Change number"
      resendAt={sent.resendAt}
      submitLabel={submitLabel}
      onSubmit={(code) => onVerified({ phone: sent.phone, code })}
      onResend={() => sendCode(sent.phone)}
      onChange={() => setSent(undefined)}
    />
  ) : (
    <NumberStep onSubmit={sendCode} />
  );
}

function NumberStep({ onSubmit }: { onSubmit: (phone: string) => Promise<void> }) {
  const form = useForm({
    schema: sendOtpSchema,
    initial: { phone: '' },
    onSubmit: ({ phone }) => onSubmit(phone),
  });
  return (
    <form {...form.formProps} className="space-y-5">
      {form.formError && <ProblemNotice message={form.formError} />}
      <TextField
        label="Mobile number"
        prefix="+91"
        type="tel"
        autoComplete="tel-national"
        {...form.field('phone')}
      />
      <Button type="submit" className="w-full" disabled={form.pending}>
        {form.pending ? 'Sending' : 'Text me a code'}
      </Button>
    </form>
  );
}

const formatPhone = (phone: string) => phone.replace(/^\+91(\d{5})(\d{5})$/, '+91 $1 $2');
