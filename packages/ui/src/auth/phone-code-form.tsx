'use client';

import { ApiError } from '@tastora/api-client';
import { useApi } from '@tastora/api-client/react';
import { sendOtpSchema, type VerifyOtpInput, verifyOtpSchema } from '@tastora/schemas';
import { useEffect, useState } from 'react';
import { Button } from '../components/button';
import { ProblemNotice } from '../components/problem-notice';
import { TextField } from '../components/text-field';
import { useForm } from '../use-form';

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
    const { resendAfterSeconds } = await client.sendOtp({ phone });
    setSent({ phone, resendAt: Date.now() + resendAfterSeconds * 1000 });
  };

  return sent ? (
    <CodeStep
      phone={sent.phone}
      resendAt={sent.resendAt}
      submitLabel={submitLabel}
      onVerified={onVerified}
      onResend={() => sendCode(sent.phone)}
      onChangeNumber={() => setSent(undefined)}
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

function CodeStep({
  phone,
  resendAt,
  submitLabel,
  onVerified,
  onResend,
  onChangeNumber,
}: {
  phone: string;
  resendAt: number;
  submitLabel: string;
  onVerified: (input: VerifyOtpInput) => Promise<void>;
  onResend: () => Promise<void>;
  onChangeNumber: () => void;
}) {
  const [notice, setNotice] = useState<string>();
  const [resending, setResending] = useState(false);
  const wait = useSecondsUntil(resendAt);
  const form = useForm({
    schema: verifyOtpSchema,
    initial: { phone, code: '' },
    onSubmit: onVerified,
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
        We sent a code to <strong className="whitespace-nowrap">{formatPhone(phone)}</strong>.{' '}
        <Button variant="link" className="min-h-0" onClick={onChangeNumber}>
          Change number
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

const formatPhone = (phone: string) => phone.replace(/^\+91(\d{5})(\d{5})$/, '+91 $1 $2');

function useSecondsUntil(time: number): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, [time]);
  return Math.max(0, Math.ceil((time - now) / 1000));
}
