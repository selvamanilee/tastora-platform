'use client';

import { useAuditLog } from '@tastora/api-client/admin';
import type { AuditEntry } from '@tastora/types';
import { ButtonLink } from '@tastora/ui';
import { describeAction, describeDetails, ENTITY_LABEL, pageOf } from './audit-labels';
import {
  type Column,
  DataTable,
  FilterDay,
  Filters,
  FilterSelect,
  SearchField,
} from './data-table';
import { formatDate } from './format';
import { useTable } from './use-table';

const COLUMNS: Column<AuditEntry>[] = [
  {
    heading: 'When',
    cell: ({ createdAt }) => <span className="whitespace-nowrap">{formatDate(createdAt)}</span>,
  },
  {
    heading: 'What happened',
    cell: ({ actorName, action, entityType, entityId }) => {
      const href = pageOf(entityType, entityId);
      return (
        <>
          <strong>{actorName ?? 'Someone with server access'}</strong> {describeAction(action)}
          {href && (
            <ButtonLink variant="link" href={href} className="ml-3 min-h-0">
              Look
            </ButtonLink>
          )}
        </>
      );
    },
  },
  {
    heading: 'Details',
    cell: ({ details }) => (
      <ul className="max-w-md break-words">
        {describeDetails(details).map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    ),
  },
];

export function AuditTable() {
  const table = useTable({ entityType: '', from: '', to: '' });
  const { filters, setFilter } = table;
  return (
    <>
      <Filters>
        <SearchField hint="Who did it" {...table} />
        <FilterSelect
          label="About"
          options={ENTITY_LABEL}
          value={filters.entityType}
          onChange={(value) => setFilter('entityType', value)}
        />
        <FilterDay label="From" value={filters.from} onChange={(day) => setFilter('from', day)} />
        <FilterDay label="To" value={filters.to} onChange={(day) => setFilter('to', day)} />
      </Filters>
      <DataTable
        query={useAuditLog(table.query)}
        getKey={({ id }) => id}
        columns={COLUMNS}
        noun="entry"
        plural="entries"
        empty={table.isNarrowed ? 'Nothing matches.' : 'Nothing has been recorded yet.'}
        page={table.page}
        onPage={table.setPage}
      />
    </>
  );
}
