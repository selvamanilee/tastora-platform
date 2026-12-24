'use client';

import { usePermissions } from '@tastora/api-client/admin';
import { useAction, useApi, useInvalidate } from '@tastora/api-client/react';
import { PERMISSION_NEEDS, type RolePermissions, type StaffPermission } from '@tastora/types';
import { ActionError, Button, QueryView, Section } from '@tastora/ui';
import { useState } from 'react';
import { PERMISSION_GROUPS, ROLE_LABELS } from './role-labels';

export function PermissionForms() {
  return (
    <>
      <p className="max-w-2xl">
        Changes apply at once to everyone with the role. Administrators can always do everything,
        and only they can change roles and permissions.
      </p>
      <QueryView query={usePermissions()} loadingLabel="Loading permissions">
        {(roles) => (
          <>
            {roles.map((role) => (
              <RoleForm key={role.role} saved={role} />
            ))}
          </>
        )}
      </QueryView>
    </>
  );
}

/** Ticking something ticks what it needs. Unticking takes away what needs it. */
export function withPermission(
  current: StaffPermission[],
  permission: StaffPermission,
  isOn: boolean,
): StaffPermission[] {
  if (isOn) {
    const needs = PERMISSION_NEEDS[permission];
    return [...new Set([...current, permission, ...(needs ? [needs] : [])])];
  }
  return current.filter((p) => p !== permission && PERMISSION_NEEDS[p] !== permission);
}

function RoleForm({ saved }: { saved: RolePermissions }) {
  const { client } = useApi();
  const invalidate = useInvalidate();
  const { run, pending, error } = useAction();
  const [chosen, setChosen] = useState(saved.permissions);
  const [isSaved, setSaved] = useState(false);
  const { name, description } = ROLE_LABELS[saved.role];
  const isChanged =
    chosen.length !== saved.permissions.length ||
    chosen.some((permission) => !saved.permissions.includes(permission));

  return (
    <Section title={name} hint={description}>
      <p>
        {saved.people === 0
          ? 'Nobody has this role.'
          : `${saved.people} ${saved.people === 1 ? 'person has' : 'people have'} this role.`}
      </p>
      <fieldset disabled={pending} className="mt-5 grid gap-x-10 gap-y-6 md:grid-cols-2">
        <legend className="sr-only">What a {name.toLowerCase()} can do</legend>
        {PERMISSION_GROUPS.map(({ title, permissions }) => (
          <div key={title}>
            <h3 className="font-bold">{title}</h3>
            {(Object.entries(permissions) as [StaffPermission, string][]).map(([key, label]) => (
              <label key={key} className="flex min-h-11 cursor-pointer items-start gap-3 py-2">
                <input
                  type="checkbox"
                  className="mt-0.5 size-5 shrink-0 accent-leaf"
                  checked={chosen.includes(key)}
                  onChange={(event) => {
                    setSaved(false);
                    setChosen(withPermission(chosen, key, event.target.checked));
                  }}
                />
                {label}
              </label>
            ))}
          </div>
        ))}
      </fieldset>
      <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-2">
        <Button
          disabled={pending || !isChanged}
          onClick={() =>
            run(async () => {
              await client.setPermissions(saved.role, { permissions: chosen });
              await invalidate('admin-permissions');
              setSaved(true);
            })
          }
        >
          {pending ? 'Saving' : `Save for ${name.toLowerCase()}s`}
        </Button>
        <span role="status">{isSaved && !isChanged && 'Permissions saved'}</span>
      </div>
      <ActionError message={error} />
    </Section>
  );
}
