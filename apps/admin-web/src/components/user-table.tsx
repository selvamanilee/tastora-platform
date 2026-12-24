'use client';

import { useAuth, useUsers } from '@tastora/api-client/react';
import type { UserSummary } from '@tastora/types';
import { Button, ProblemNotice, Skeleton, TextField } from '@tastora/ui';
import { useState } from 'react';
import { Pager } from './pager';
import { ROLE_LABELS } from './role-labels';
import { RolesDialog } from './roles-dialog';
import { useSearch } from './use-search';

const PAGE_SIZE = 20;

export function UserTable() {
  const auth = useAuth();
  const { text, setText, search, page, setPage } = useSearch();
  const [editing, setEditing] = useState<UserSummary>();
  const { data, error, isFetching, refetch } = useUsers({ search, page, pageSize: PAGE_SIZE });

  if (auth.status !== 'signed-in') return null;
  const canEdit = auth.user.permissions.includes('users:manage-roles');

  return (
    <>
      <TextField
        label="Search by name, email or phone"
        type="search"
        maxLength={100}
        className="max-w-md"
        value={text}
        onChange={(event) => setText(event.target.value)}
      />

      <div className="mt-8">
        {error ? (
          <ProblemNotice message={error.message}>
            <Button onClick={() => refetch()} disabled={isFetching}>
              Load users
            </Button>
          </ProblemNotice>
        ) : !data ? (
          <div role="status" className="space-y-3">
            <span className="sr-only">Loading users</span>
            {Array.from({ length: 5 }, (_, i) => (
              <Skeleton key={i} className="h-14 w-full" />
            ))}
          </div>
        ) : data.items.length === 0 ? (
          <div>
            <p>No one matches “{search}”.</p>
            <Button variant="link" onClick={() => setText('')}>
              Clear search
            </Button>
          </div>
        ) : (
          <>
            <div className="relative overflow-x-auto" aria-busy={isFetching}>
              <table className="w-full min-w-[44rem] border-collapse text-left">
                <thead>
                  <tr className="border-b-2 border-foreground">
                    <th className="py-2 pr-6">Name</th>
                    <th className="py-2 pr-6">Contact</th>
                    <th className="py-2 pr-6">Roles</th>
                    {canEdit && (
                      <th className="py-2">
                        <span className="sr-only">Actions</span>
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((user) => (
                    <tr key={user.id} className="border-b border-border align-top">
                      <td className="py-3 pr-6 font-semibold">
                        {user.name ?? 'No name yet'}
                        {user.status === 'suspended' && (
                          <span className="block font-normal text-destructive">Suspended</span>
                        )}
                      </td>
                      <td className="py-3 pr-6">
                        {[user.email, user.phone].filter(Boolean).map((contact) => (
                          <span key={contact} className="block">
                            {contact}
                          </span>
                        ))}
                      </td>
                      <td className="py-3 pr-6">
                        {user.roles.map((role) => ROLE_LABELS[role].name).join(', ') || 'None'}
                      </td>
                      {canEdit && (
                        <td className="py-3 text-right whitespace-nowrap">
                          {user.id === auth.user.id ? (
                            <span className="text-muted-foreground">You</span>
                          ) : (
                            <Button
                              variant="link"
                              className="min-h-0"
                              aria-label={`Change roles for ${user.name ?? user.phone ?? user.email}`}
                              onClick={() => setEditing(user)}
                            >
                              Change roles
                            </Button>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pager
              total={data.total}
              page={page}
              pageSize={PAGE_SIZE}
              noun="user"
              onPage={setPage}
            />
          </>
        )}
      </div>
      {editing && <RolesDialog user={editing} onClose={() => setEditing(undefined)} />}
    </>
  );
}
