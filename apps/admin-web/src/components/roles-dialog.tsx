'use client';

import { useAction, useApi, useInvalidate } from '@tastora/api-client/react';
import { type Role, ROLES, type UserSummary } from '@tastora/types';
import { Button, Dialog, ProblemNotice } from '@tastora/ui';
import { useState } from 'react';
import { ROLE_LABELS } from './role-labels';

export function RolesDialog({ user, onClose }: { user: UserSummary; onClose: () => void }) {
  const { client } = useApi();
  const invalidate = useInvalidate();
  const [selected, setSelected] = useState<Role[]>(user.roles);
  const { run, pending, error } = useAction();

  const toggle = (role: Role, on: boolean) =>
    setSelected((roles) => (on ? [...roles, role] : roles.filter((r) => r !== role)));

  const save = async (close: () => void) => {
    const saved = await run(async () => {
      await client.setUserRoles(user.id, { roles: selected });
      await invalidate('users');
    });
    if (saved) close();
  };

  return (
    <Dialog title={`Roles for ${user.name ?? user.phone ?? user.email}`} onClose={onClose}>
      {(close) => (
        <>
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
                  <span className="block text-muted-foreground">
                    {ROLE_LABELS[role].description}
                  </span>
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
            <Button onClick={() => save(close)} disabled={pending}>
              {pending ? 'Saving' : 'Save roles'}
            </Button>
            <Button variant="link" onClick={close} disabled={pending}>
              Cancel
            </Button>
          </div>
        </>
      )}
    </Dialog>
  );
}
