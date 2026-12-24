'use client';

import {
  useAction,
  useApi,
  useAuth,
  useContactSettings,
  useInvalidate,
  usePush,
} from '@tastora/api-client/react';
import { sendEmailCodeSchema } from '@tastora/schemas';
import type { ContactSettings as Settings } from '@tastora/types';
import { type ReactNode, useState } from 'react';
import { Button } from '../components/button';
import { ActionError } from '../components/page-parts';
import { ProblemNotice } from '../components/problem-notice';
import { QueryView } from '../components/query-view';
import { Switch } from '../components/switch';
import { TextField } from '../components/text-field';
import { useForm } from '../use-form';
import { CodeStep, resendTime } from './code-step';

/** How someone hears about their orders while the app is closed. */
export function ContactSettings() {
  const query = useContactSettings();
  return (
    <QueryView query={query} loadingLabel="Loading how we reach you">
      {(settings) =>
        settings.available.length === 0 ? (
          <p>News about your orders appears here in the app.</p>
        ) : (
          <>
            <p className="max-w-lg">
              News about your orders always appears here in the app. Choose what else you want.
            </p>
            <ul className="mt-3 divide-y divide-border">
              {settings.pushKey && <PushRow pushKey={settings.pushKey} />}
              {settings.available.includes('email') && <EmailRow email={settings.email} />}
              {settings.available.includes('sms') && <SmsRow sms={settings.sms} />}
            </ul>
          </>
        )
      }
    </QueryView>
  );
}

function Row({ title, detail, children }: { title: string; detail: string; children?: ReactNode }) {
  return (
    <li className="py-4">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1">
        <div className="min-w-0">
          <p className="font-semibold">{title}</p>
          <p className="break-words text-muted-foreground">{detail}</p>
        </div>
        {children}
      </div>
    </li>
  );
}

const PUSH_DETAIL = {
  unsupported: 'This browser can’t show them.',
  'needs-install': 'Add this page to your home screen, and open it from there to switch them on.',
  blocked: 'Your browser blocks them. Allow notifications for this site in its settings.',
  off: 'Shown on this device, also when the page is closed.',
  on: 'Shown on this device, also when the page is closed.',
};

function PushRow({ pushKey }: { pushKey: string }) {
  const { state, toggle } = usePush(pushKey);
  const { run, pending, error } = useAction();
  return (
    <>
      <Row title="Notifications" detail={state ? PUSH_DETAIL[state] : 'Checking this device'}>
        {(state === 'on' || state === 'off') && (
          <Switch
            checked={state === 'on'}
            label="Notifications on this device"
            text={state === 'on' ? 'On' : 'Off'}
            disabled={pending}
            onChange={(isOn) => run(() => toggle(isOn))}
          />
        )}
      </Row>
      <ActionError message={error} />
    </>
  );
}

/** Saves one switch. */
function useSave() {
  const { client } = useApi();
  const invalidate = useInvalidate();
  const { run, ...rest } = useAction();
  const save = (input: { email?: boolean; sms?: boolean }) =>
    run(async () => {
      await client.updateContactSettings(input);
      await invalidate('contact-settings');
    });
  return { save, ...rest };
}

function EmailRow({ email }: { email: Settings['email'] }) {
  const { save, pending, error } = useSave();
  const [isConfirming, setIsConfirming] = useState(false);
  if (isConfirming) {
    return (
      <li className="py-4">
        <p className="mb-4 font-semibold">Email</p>
        <EmailCodeForm address={email?.address} onDone={() => setIsConfirming(false)} />
      </li>
    );
  }
  if (!email?.isConfirmed) {
    return (
      <Row
        title="Email"
        detail={email ? `Confirm that ${email.address} is yours first.` : 'No address added'}
      >
        <Button variant="link" onClick={() => setIsConfirming(true)}>
          {email ? 'Confirm address' : 'Add an address'}
        </Button>
      </Row>
    );
  }
  return (
    <>
      <Row title="Email" detail={email.address}>
        <Switch
          checked={email.isOn}
          label="News by email"
          text={email.isOn ? 'On' : 'Off'}
          disabled={pending}
          onChange={(isOn) => save({ email: isOn })}
        />
      </Row>
      <ActionError message={error} />
    </>
  );
}

function SmsRow({ sms }: { sms: Settings['sms'] }) {
  const { save, pending, error } = useSave();
  if (!sms) return <Row title="Text messages" detail="Add a mobile number above first." />;
  return (
    <>
      <Row title="Text messages" detail={`Only when something needs you, to ${sms.phone}`}>
        <Switch
          checked={sms.isOn}
          label="News by text message"
          text={sms.isOn ? 'On' : 'Off'}
          disabled={pending}
          onChange={(isOn) => save({ sms: isOn })}
        />
      </Row>
      <ActionError message={error} />
    </>
  );
}

/** Proves that an address is theirs. One they registered with cannot be replaced here. */
function EmailCodeForm({ address, onDone }: { address?: string; onDone: () => void }) {
  const { client } = useApi();
  const { setUser } = useAuth();
  const invalidate = useInvalidate();
  const [sent, setSent] = useState<{ email: string; resendAt: number }>();
  const sendCode = async (email: string) => {
    setSent({ email, resendAt: resendTime(await client.sendEmailCode({ email })) });
  };
  const form = useForm({
    schema: sendEmailCodeSchema,
    initial: { email: address ?? '' },
    onSubmit: ({ email }) => sendCode(email),
  });

  if (sent) {
    return (
      <div className="max-w-md">
        <CodeStep
          sentTo={sent.email}
          changeLabel={address ? 'Cancel' : 'Change address'}
          resendAt={sent.resendAt}
          submitLabel="Confirm address"
          onSubmit={async (code) => {
            setUser(await client.confirmEmail({ email: sent.email, code }));
            await invalidate('contact-settings');
            onDone();
          }}
          onResend={() => sendCode(sent.email)}
          onChange={() => (address ? onDone() : setSent(undefined))}
        />
      </div>
    );
  }
  return (
    <form {...form.formProps} className="max-w-md space-y-5">
      {form.formError && <ProblemNotice message={form.formError} />}
      {address ? (
        <p className="break-words">We’ll send a code to {address}.</p>
      ) : (
        <TextField label="Email" type="email" autoComplete="email" {...form.field('email')} />
      )}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <Button type="submit" disabled={form.pending}>
          {form.pending ? 'Sending' : 'Email me a code'}
        </Button>
        <Button variant="link" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
