'use client';

import { useUsers } from '@tastora/api-client/react';
import { type Role, ROLES, type UserStatus, type UserSummary } from '@tastora/types';
import { ButtonLink } from '@tastora/ui';
import { type Column, DataTable, Filters, FilterSelect, SearchField } from './data-table';
import { formatDate } from './format';
import { ROLE_LABELS } from './role-labels';
import { useTable } from './use-table';

const ROLE_NAME = Object.fromEntries(ROLES.map((role) => [role, ROLE_LABELS[role].name])) as Record<
  Role,
  string
>;

const COLUMNS: Column<UserSummary>[] = [
  {
    heading: 'Name',
    cell: ({ id, name, status }) => (
      <>
        <ButtonLink
          variant="link"
          href={`/users/${id}`}
          className="min-h-0 justify-start text-left"
        >
          {name ?? 'No name yet'}
        </ButtonLink>
        {status === 'suspended' && <span className="block text-destructive">Suspended</span>}
      </>
    ),
  },
  {
    heading: 'Contact',
    cell: ({ email, phone }) =>
      [email, phone].filter(Boolean).map((contact) => (
        <span key={contact} className="block">
          {contact}
        </span>
      )),
  },
  { heading: 'Roles', cell: ({ roles }) => roles.map((r) => ROLE_NAME[r]).join(', ') || 'None' },
  { heading: 'Joined', cell: ({ createdAt }) => formatDate(createdAt) },
];

export function UserTable() {
  const table = useTable({ role: '' as Role | '', status: '' as UserStatus | '' });
  const { filters, setFilter } = table;
  return (
    <>
      <Filters>
        <SearchField hint="Name, email or phone" {...table} />
        <FilterSelect
          label="Role"
          options={ROLE_NAME}
          value={filters.role}
          onChange={(role) => setFilter('role', role)}
        />
        <FilterSelect
          label="Account"
          options={{ active: 'Active', suspended: 'Suspended' }}
          value={filters.status}
          onChange={(status) => setFilter('status', status)}
        />
      </Filters>
      <DataTable
        query={useUsers(table.query)}
        getKey={({ id }) => id}
        columns={COLUMNS}
        noun="user"
        empty="No one matches."
        page={table.page}
        onPage={table.setPage}
      />
    </>
  );
}
