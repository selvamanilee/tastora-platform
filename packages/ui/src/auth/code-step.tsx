'use client';

import { ApiError } from '@tastora/api-client';
import { otpCodeSchema } from '@tastora/schemas';
import type { OtpSent } from '@tastora/types';
import { useEffect, useState } from 'react';
import { z } from 'zod';
import { Button } from '../components/button';
import { ProblemNotice } from '../components/problem-notice';
import { TextField } from '../components/text-field';
import { useForm } from '../use-form';

const codeSchema = z.object({ code: otpCodeSchema });

/** When another code can be sent. */
export const resendTime = ({ resendAfterSeconds }: OtpSent) =>
  Date.now() + resendAfterSeconds * 1000;

/** Asks for the code that was sent to a phone or an email address. */
export function CodeStep({
  sentTo,
  changeLabel,
  resendAt,
  submitLabel,
  onSubmit,
  onResend,
  onChange,
}: {
  sentTo: string;
  changeLabel: string;
  resendAt: number;
  submitLabel: string;
  onSubmit: (code: string) => Promise<void>;
  onResend: () => Promise<void>;
  onChange: () => void;
}) {
  const [notice, setNotice] = useState<string>();
  const [resending, setResending] = useState(false);
  const wait = useSecondsUntil(resendAt);
  const form = useForm({
    schema: codeSchema,
    initial: { code: '' },
    onSubmit: ({ code }) => onSubmit(code),
    errorFields: { OTP_INCORRECT: 'code', OTP_EXPIRED: 'code' },
  });

  const resend = async () => {
    setResending(true);
    try {
      await onResend();
      setNotice('We sent a new code. The old one no longer works.');
    } catch (error) {
      setNotice(error instanceof ApiError ? error.message : 'We couldn’t send a new code.');
    } finally {
      setResending(false);
    }
  };

  return (
    <form {...form.formProps} className="space-y-5">
      <p>
        We sent a code to <strong className="break-words">{sentTo}</strong>.{' '}
        <Button variant="link" className="min-h-0" onClick={onChange}>
          {changeLabel}
        </Button>
      </p>
      {form.formError && <ProblemNotice message={form.formError} />}
      <TextField
        label="6-digit code"
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={6}
        autoFocus
        {...form.field('code')}
      />
      <Button type="submit" className="w-full" disabled={form.pending}>
        {form.pending ? 'Checking' : submitLabel}
      </Button>
      <div>
        {wait > 0 ? (
          <p className="text-muted-foreground">You can ask for a new code in {wait} seconds.</p>
        ) : (
          <Button variant="link" onClick={resend} disabled={resending}>
            {resending ? 'Sending' : 'Send a new code'}
          </Button>
        )}
        <p role="status">{notice}</p>
      </div>
    </form>
  );
}

function useSecondsUntil(time: number): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, [time]);
  return Math.max(0, Math.ceil((time - now) / 1000));
}
