'use client';

import { useMessages } from '@tastora/api-client/admin';
import { useAction, useApi, useInvalidate } from '@tastora/api-client/react';
import { MESSAGE_STATUSES, type OutgoingMessage } from '@tastora/types';
import { ActionError, Button } from '@tastora/ui';
import { useSearchParams } from 'next/navigation';
import { type Column, DataTable, Detail, Filters, FilterSelect, SearchField } from './data-table';
import { formatDate } from './format';
import { CHANNEL_LABEL, MESSAGE_STATUS_LABEL, MessageTag } from './message-labels';
import { pick, useTable } from './use-table';

const COLUMNS: Column<OutgoingMessage>[] = [
  {
    heading: 'Written',
    cell: ({ createdAt }) => <span className="whitespace-nowrap">{formatDate(createdAt)}</span>,
  },
  {
    heading: 'To',
    cell: ({ person, channel }) => (
      <>
        <strong>{person.name ?? 'No name'}</strong>
        <Detail>{CHANNEL_LABEL[channel]}</Detail>
      </>
    ),
  },
  { heading: 'Message', cell: ({ message }) => <p className="max-w-sm">{message}</p> },
  {
    heading: 'Status',
    cell: (item) => (
      <>
        <MessageTag status={item.status} />
        {item.problem && <span className="mt-1 block max-w-64 break-words">{item.problem}</span>}
        {item.attempts > 1 && <Detail>{item.attempts} tries</Detail>}
        {item.status === 'failed' && <Retry id={item.id} />}
      </>
    ),
  },
];

export function MessageTable() {
  const status = pick(MESSAGE_STATUSES, useSearchParams().get('status'));
  const table = useTable({ status: status ?? '', channel: '' } as {
    status: OutgoingMessage['status'] | '';
    channel: OutgoingMessage['channel'] | '';
  });
  const { filters, setFilter } = table;
  return (
    <>
      <Filters>
        <SearchField hint="Name, email or phone" {...table} />
        <FilterSelect
          label="Status"
          options={MESSAGE_STATUS_LABEL}
          value={filters.status}
          onChange={(value) => setFilter('status', value)}
        />
        <FilterSelect
          label="Sent by"
          options={CHANNEL_LABEL}
          value={filters.channel}
          onChange={(value) => setFilter('channel', value)}
        />
      </Filters>
      <DataTable
        query={useMessages(table.query)}
        getKey={({ id }) => id}
        columns={COLUMNS}
        noun="message"
        empty={table.isNarrowed ? 'No messages match.' : 'No message has been sent yet.'}
        page={table.page}
        onPage={table.setPage}
      />
    </>
  );
}

function Retry({ id }: { id: string }) {
  const { client } = useApi();
  const invalidate = useInvalidate();
  const { run, pending, error } = useAction();
  return (
    <>
      <Button
        variant="link"
        className="mt-1"
        disabled={pending}
        // Also after a refusal: someone else may have sent it again.
        onClick={() =>
          run(() => client.retryMessage(id).finally(() => invalidate('admin-messages')))
        }
      >
        {pending ? 'Sending' : 'Send again'}
      </Button>
      <ActionError message={error} />
    </>
  );
}
