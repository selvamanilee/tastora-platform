'use client';

import { ApiError } from '@tastora/api-client';
import { useApi, useAuth, useInvalidate, useSessions } from '@tastora/api-client/react';
import type { AppName, CurrentUser, SessionInfo } from '@tastora/types';
import { type ReactNode, useState } from 'react';
import { Button } from '../components/button';
import { ProblemNotice } from '../components/problem-notice';
import { Skeleton } from '../components/skeleton';
import { ContactSettings } from './contact-settings';
import { NameForm } from './name-form';
import { PhoneCodeForm } from './phone-code-form';
import { RequireAuth } from './require-auth';

const APP_LABEL: Record<AppName, string> = {
  customer: 'Tastora',
  partner: 'Tastora Partner',
  delivery: 'Tastora Delivery',
  admin: 'Tastora Admin',
};

const dateFormat = new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Asia/Kolkata',
});

export function AccountPage() {
  return (
    <main className="mx-auto w-full max-w-2xl px-5 py-10 sm:px-10 sm:py-14">
      <RequireAuth>
        <Account />
      </RequireAuth>
    </main>
  );
}

function Account() {
  const auth = useAuth();
  const { app } = useApi();
  if (auth.status !== 'signed-in') return null;
  const { user } = auth;
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="display-type text-4xl">Your account</h1>
        <SignOutButton />
      </div>
      <Section title="Your name">
        <NameForm initialName={user.name ?? ''} submitLabel="Save name" />
      </Section>
      <Section title="How you sign in">
        {user.email && <p>Email and password, with {user.email}</p>}
        <PhoneSetting user={user} />
      </Section>
      {/* The admin app sends nobody news. */}
      {app !== 'admin' && (
        <Section title="How we reach you">
          <ContactSettings />
        </Section>
      )}
      <Section title="Where you’re signed in">
        <Sessions />
      </Section>
    </>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-10 border-t border-border pt-6">
      <h2 className="text-2xl font-bold">{title}</h2>
      <div className="mt-4">{children}</div>
    </section>
  );
}

function SignOutButton() {
  const { signOut } = useAuth();
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);
  const onClick = async () => {
    setPending(true);
    try {
      await signOut();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : 'You’re still signed in. Try again.');
      setPending(false);
    }
  };
  return (
    <div>
      <Button variant="outline" onClick={onClick} disabled={pending}>
        {pending ? 'Signing out' : 'Sign out'}
      </Button>
      {error && (
        <p role="alert" className="mt-2 text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

function PhoneSetting({ user }: { user: CurrentUser }) {
  const { client } = useApi();
  const { setUser } = useAuth();
  const invalidate = useInvalidate();
  const [editing, setEditing] = useState(false);

  if (editing) {
    return (
      <div className="mt-5 max-w-md">
        <PhoneCodeForm
          submitLabel="Save number"
          onVerified={async (input) => {
            setUser(await client.linkPhone(input));
            await invalidate('contact-settings');
            setEditing(false);
          }}
        />
        <Button variant="link" className="mt-3" onClick={() => setEditing(false)}>
          {user.phone ? 'Keep the current number' : 'Cancel'}
        </Button>
      </div>
    );
  }
  return (
    <div className="mt-2 flex flex-wrap items-center gap-x-6">
      <p>{user.phone ? `Codes sent to ${user.phone}` : 'No mobile number added'}</p>
      <Button variant="link" onClick={() => setEditing(true)}>
        {user.phone ? 'Change number' : 'Add a number'}
      </Button>
    </div>
  );
}

function Sessions() {
  const { data, error, refetch, isFetching } = useSessions();
  if (error) {
    return (
      <ProblemNotice message={error.message}>
        <Button onClick={() => refetch()} disabled={isFetching}>
          Load sessions
        </Button>
      </ProblemNotice>
    );
  }
  if (!data) return <Skeleton className="h-20 w-full" />;
  return (
    <ul className="divide-y divide-border">
      {data.map((session) => (
        <SessionRow key={session.id} session={session} />
      ))}
    </ul>
  );
}

function SessionRow({ session }: { session: SessionInfo }) {
  const { client } = useApi();
  const invalidate = useInvalidate();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const device = describeDevice(session.userAgent);

  const end = async () => {
    setPending(true);
    setError(undefined);
    try {
      await client.endSession(session.id);
    } catch (cause) {
      // “Not found” means it had already ended, which is what was wanted.
      if (!(cause instanceof ApiError && cause.status === 404)) {
        setError(cause instanceof ApiError ? cause.message : 'Something went wrong. Try again.');
        setPending(false);
        return;
      }
    }
    await invalidate('sessions');
  };

  return (
    <li className="flex items-center justify-between gap-6 py-4">
      <div>
        <p className="font-semibold">
          {device}, {APP_LABEL[session.app]}
        </p>
        <p className="text-muted-foreground">
          {session.isCurrent
            ? 'This device'
            : `Last used ${dateFormat.format(new Date(session.lastUsedAt))}`}
        </p>
        {error && (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        )}
      </div>
      {!session.isCurrent && (
        <Button
          variant="link"
          onClick={end}
          disabled={pending}
          aria-label={`Sign out ${device}, ${APP_LABEL[session.app]}`}
        >
          {pending ? 'Signing out' : 'Sign out'}
        </Button>
      )}
    </li>
  );
}

/** Rough, but enough to recognise your own devices. Order matters: Edge also says “Chrome”. */
function describeDevice(userAgent: string | null): string {
  const find = (names: [RegExp, string][]) => names.find(([p]) => p.test(userAgent ?? ''))?.[1];
  const browser = find([
    [/Edg\//, 'Edge'],
    [/OPR\//, 'Opera'],
    [/SamsungBrowser/, 'Samsung Internet'],
    [/Firefox|FxiOS/, 'Firefox'],
    [/Chrome|CriOS/, 'Chrome'],
    [/Safari/, 'Safari'],
  ]);
  const system = find([
    [/Android/, 'Android'],
    [/iPhone|iPad/, 'iOS'],
    [/Windows/, 'Windows'],
    [/Mac OS X/, 'Mac'],
    [/Linux/, 'Linux'],
  ]);
  return browser && system ? `${browser} on ${system}` : (browser ?? system ?? 'Unknown device');
}
