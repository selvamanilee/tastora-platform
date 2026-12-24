'use client';

import { ApiError } from '@tastora/api-client';
import { useApi, useInvalidate, useTicket } from '@tastora/api-client/react';
import { formatOrderNumber, ticketReplySchema } from '@tastora/schemas';
import type { Ticket } from '@tastora/types';
import { useEffect } from 'react';
import { Button } from '../components/button';
import { BackLink } from '../components/page-parts';
import { ProblemNotice } from '../components/problem-notice';
import { QueryView } from '../components/query-view';
import { TextArea } from '../components/text-field';
import { formatDateTime } from '../dates';
import { cn } from '../lib';
import { useForm } from '../use-form';
import { TicketStatusTag } from './ticket-status';

/** One question, with its answers. */
export function TicketPage({ id }: { id: string }) {
  const query = useTicket(id);
  const isMissing = query.error instanceof ApiError && [400, 404].includes(query.error.status ?? 0);
  return (
    <>
      <BackLink href="/support">All questions</BackLink>
      {isMissing ? (
        <>
          <h1 className="display-type text-4xl">We can’t find this question</h1>
          <p className="mt-4 text-lg">Check that you’re signed in with the account that asked.</p>
        </>
      ) : (
        <QueryView query={query} loadingLabel="Loading your question">
          {(ticket) => <Conversation ticket={ticket} />}
        </QueryView>
      )}
    </>
  );
}

function Conversation({ ticket }: { ticket: Ticket }) {
  const { client } = useApi();
  const invalidate = useInvalidate();
  const { id, messages } = ticket;
  const count = messages.length;

  // Seen, so the news about it is old. It is only a mark, so a failure can wait for the next visit.
  useEffect(() => {
    client.readTicket(id).then(
      () => invalidate('notifications'),
      () => {},
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once for each new message
  }, [id, count]);

  return (
    <div className="max-w-2xl">
      <TicketStatusTag status={ticket.status} />
      <h1 className="display-type mt-3 text-[clamp(1.875rem,4.5vw,2.75rem)] break-words">
        {ticket.subject}
      </h1>
      {ticket.orderNumber && (
        <p className="mt-2 text-muted-foreground">
          About order {formatOrderNumber(ticket.orderNumber)}
        </p>
      )}
      <ol aria-label="Messages" className="mt-7 space-y-4">
        {messages.map((message) => (
          <li
            key={message.id}
            className={cn('rounded-md p-4', message.isStaff ? 'bg-steel' : 'bg-muted sm:ml-12')}
          >
            <p className="flex flex-wrap justify-between gap-x-4">
              <span className="font-semibold">{message.isStaff ? 'Tastora support' : 'You'}</span>
              <time dateTime={message.createdAt} className="text-muted-foreground">
                {formatDateTime(message.createdAt)}
              </time>
            </p>
            <p className="mt-1 break-words whitespace-pre-line">{message.body}</p>
          </li>
        ))}
      </ol>
      {ticket.status === 'open' && (
        <p className="mt-6">We’ll answer here. You can close this page in the meantime.</p>
      )}
      <ReplyForm key={count} ticket={ticket} />
    </div>
  );
}

function ReplyForm({ ticket }: { ticket: Ticket }) {
  const { client } = useApi();
  const invalidate = useInvalidate();
  const form = useForm({
    schema: ticketReplySchema,
    initial: { message: '' },
    onSubmit: async (input) => {
      await client.replyToTicket(ticket.id, input);
      await invalidate('tickets');
    },
  });
  return (
    <form {...form.formProps} className="mt-8 space-y-4">
      {form.formError && <ProblemNotice message={form.formError} />}
      <TextArea
        label={ticket.status === 'resolved' ? 'Not solved? Tell us more' : 'Add something'}
        {...form.field('message')}
      />
      <Button type="submit" disabled={form.pending}>
        {form.pending ? 'Sending' : 'Send message'}
      </Button>
    </form>
  );
}
