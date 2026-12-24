'use client';

import { useAdminTickets } from '@tastora/api-client/admin';
import { formatOrderNumber } from '@tastora/schemas';
import type { AdminTicketSummary, TicketAudience, TicketStatus, TicketTopic } from '@tastora/types';
import { ButtonLink, TicketStatusTag } from '@tastora/ui';
import { type Column, DataTable, Detail, Filters, FilterSelect, SearchField } from './data-table';
import { formatDate } from './format';
import { useTable } from './use-table';

export const AUDIENCE_LABEL: Record<TicketAudience, string> = {
  customer: 'Customer',
  partner: 'Restaurant',
  delivery: 'Delivery partner',
};
export const TOPIC: Record<TicketTopic, string> = {
  order: 'Order',
  payment: 'Payment or refund',
  delivery: 'Delivery',
  account: 'Account',
  other: 'Something else',
};
const STATUS: Record<TicketStatus, string> = {
  open: 'Waiting for an answer',
  answered: 'Answered',
  resolved: 'Resolved',
};

const COLUMNS: Column<AdminTicketSummary>[] = [
  {
    heading: 'Question',
    cell: ({ id, subject, topic, orderNumber }) => (
      <>
        <ButtonLink
          variant="link"
          href={`/support/${id}`}
          className="min-h-0 justify-start text-left break-words"
        >
          {subject}
        </ButtonLink>
        <Detail>
          {TOPIC[topic]}
          {orderNumber && ` ${formatOrderNumber(orderNumber)}`}
        </Detail>
      </>
    ),
  },
  { heading: 'Status', cell: ({ status }) => <TicketStatusTag status={status} /> },
  {
    heading: 'From',
    cell: ({ personName, audience }) => (
      <>
        {personName ?? 'No name'}
        <Detail>{AUDIENCE_LABEL[audience]}</Detail>
      </>
    ),
  },
  { heading: 'Looked after by', cell: ({ assigneeName }) => assigneeName ?? 'Nobody' },
  { heading: 'Last message', cell: ({ lastMessageAt }) => formatDate(lastMessageAt) },
];

export function TicketTable() {
  const table = useTable({
    status: 'open' as TicketStatus | '',
    topic: '' as TicketTopic | '',
    audience: '' as TicketAudience | '',
    assignee: '' as 'me' | 'nobody' | '',
  });
  const { filters, setFilter } = table;
  return (
    <>
      <Filters>
        <FilterSelect
          label="Status"
          options={STATUS}
          value={filters.status}
          onChange={(value) => setFilter('status', value)}
        />
        <FilterSelect
          label="Looked after by"
          all="Anyone"
          options={{ me: 'Me', nobody: 'Nobody' }}
          value={filters.assignee}
          onChange={(value) => setFilter('assignee', value)}
        />
        <FilterSelect
          label="About"
          options={TOPIC}
          value={filters.topic}
          onChange={(value) => setFilter('topic', value)}
        />
        <FilterSelect
          label="From"
          all="Everyone"
          options={AUDIENCE_LABEL}
          value={filters.audience}
          onChange={(value) => setFilter('audience', value)}
        />
        <SearchField hint="Question, person or order number" {...table} />
      </Filters>
      <DataTable
        query={useAdminTickets(table.query)}
        getKey={({ id }) => id}
        columns={COLUMNS}
        noun="question"
        empty={filters.status === 'open' ? 'Nothing waits for an answer.' : 'No questions match.'}
        page={table.page}
        onPage={table.setPage}
        className="min-w-[52rem]"
      />
    </>
  );
}
