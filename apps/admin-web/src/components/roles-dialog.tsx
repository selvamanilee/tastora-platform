'use client';

import { ApiError } from '@tastora/api-client';
import { useApi, useInvalidate } from '@tastora/api-client/react';
import { type Role, ROLES, type UserSummary } from '@tastora/types';
import { Button, ProblemNotice } from '@tastora/ui';
import { useEffect, useId, useRef, useState } from 'react';
import { ROLE_LABELS } from './role-labels';

export function RolesDialog({ user, onClose }: { user: UserSummary; onClose: () => void }) {
  const { client } = useApi();
  const invalidate = useInvalidate();
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [selected, setSelected] = useState<Role[]>(user.roles);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();

  // The native dialog traps focus, closes on Escape and returns focus to the button.
  useEffect(() => dialog.current?.showModal(), []);

  const toggle = (role: Role, on: boolean) =>
    setSelected((roles) => (on ? [...roles, role] : roles.filter((r) => r !== role)));

  const save = async () => {
    setPending(true);
    setError(undefined);
    try {
      await client.setUserRoles(user.id, { roles: selected });
      await invalidate('users');
      dialog.current?.close();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : 'Something went wrong. Try again.');
      setPending(false);
    }
  };

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      onClose={onClose}
      className="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-md bg-white p-6 text-foreground backdrop:bg-leaf-deep/60 sm:p-8"
    >
      <h2 id={titleId} className="text-2xl font-bold">
        Roles for {user.name ?? user.phone ?? user.email}
      </h2>
      <p className="mt-1 text-muted-foreground">Changes apply as soon as you save.</p>
      <fieldset className="mt-5 space-y-1" disabled={pending}>
        <legend className="sr-only">Roles</legend>
        {ROLES.map((role) => (
          <label key={role} className="flex min-h-11 cursor-pointer items-start gap-3 py-1.5">
            <input
              type="checkbox"
              className="mt-1 size-5 shrink-0 accent-leaf"
              checked={selected.includes(role)}
              onChange={(event) => toggle(role, event.target.checked)}
            />
            <span>
              <span className="block font-semibold">{ROLE_LABELS[role].name}</span>
              <span className="block text-muted-foreground">{ROLE_LABELS[role].description}</span>
            </span>
          </label>
        ))}
      </fieldset>
      {error && (
        <div className="mt-4">
          <ProblemNotice message={error} />
        </div>
      )}
      <div className="mt-6 flex items-center gap-6">
        <Button onClick={save} disabled={pending}>
          {pending ? 'Saving' : 'Save roles'}
        </Button>
        <Button variant="link" onClick={() => dialog.current?.close()} disabled={pending}>
          Cancel
        </Button>
      </div>
    </dialog>
  );
}
