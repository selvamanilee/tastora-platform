'use client';

import { useAdminTicket } from '@tastora/api-client/admin';
import { useAction, useApi, useInvalidate } from '@tastora/api-client/react';
import {
  adminTicketReplySchema,
  formatOrderNumber,
  type UpdateTicketInput,
} from '@tastora/schemas';
import type { AdminTicket } from '@tastora/types';
import {
  ActionError,
  Button,
  ButtonLink,
  cn,
  ProblemNotice,
  QueryView,
  TextArea,
  TicketStatusTag,
  useCan,
  useForm,
} from '@tastora/ui';
import { formatDate } from './format';
import { Fact } from './review-parts';
import { AUDIENCE_LABEL, TOPIC } from './ticket-table';

export function TicketDetails({ id }: { id: string }) {
  return (
    <QueryView query={useAdminTicket(id)} loadingLabel="Loading question">
      {(ticket) => <Details ticket={ticket} />}
    </QueryView>
  );
}

function Details({ ticket }: { ticket: AdminTicket }) {
  const { client } = useApi();
  const invalidate = useInvalidate();
  const can = useCan();
  const { run, pending, error } = useAction();
  const { id, person, messages, isMine } = ticket;
  const update = (input: UpdateTicketInput) =>
    run(async () => {
      await client.updateTicket(id, input);
      await invalidate('admin-tickets', 'admin-dashboard');
    });
  const personName = person.name ?? 'No name';

  return (
    <>
      <TicketStatusTag status={ticket.status} />
      <h1 className="display-type mt-3 max-w-3xl text-4xl break-words">{ticket.subject}</h1>
      <div className="mt-6 flex flex-wrap gap-4">
        <Button variant="outline" disabled={pending} onClick={() => update({ isMine: !isMine })}>
          {isMine ? 'Leave it to someone else' : 'Take this question'}
        </Button>
        <Button
          variant="outline"
          disabled={pending}
          onClick={() => update({ status: ticket.status === 'resolved' ? 'open' : 'resolved' })}
        >
          {ticket.status === 'resolved' ? 'Open again' : 'Mark as resolved'}
        </Button>
      </div>
      <ActionError message={error} />

      <div className="mt-9 grid items-start gap-10 xl:grid-cols-[1fr_18rem]">
        <dl className="grid gap-5 rounded-md bg-muted p-5 sm:grid-cols-2 xl:order-last xl:grid-cols-1">
          <Fact label="From">
            {can('users:read') ? (
              <ButtonLink variant="link" href={`/users/${person.id}`} className="min-h-0">
                {personName}
              </ButtonLink>
            ) : (
              personName
            )}
            {[person.phone, person.email].filter(Boolean).map((contact) => (
              <span key={contact} className="block font-normal">
                {contact}
              </span>
            ))}
          </Fact>
          <Fact label="Asked in">{AUDIENCE_LABEL[ticket.audience]} app</Fact>
          <Fact label="About">
            {ticket.orderNumber && ticket.orderId ? (
              can('orders:read') ? (
                <ButtonLink variant="link" href={`/orders/${ticket.orderId}`} className="min-h-0">
                  Order {formatOrderNumber(ticket.orderNumber)}
                </ButtonLink>
              ) : (
                `Order ${formatOrderNumber(ticket.orderNumber)}`
              )
            ) : (
              TOPIC[ticket.topic]
            )}
          </Fact>
          <Fact label="Looked after by">{ticket.assigneeName ?? 'Nobody'}</Fact>
        </dl>
        <div className="max-w-2xl min-w-0">
          <ol aria-label="Messages" className="space-y-4">
            {messages.map((message) => (
              <li
                key={message.id}
                className={cn(
                  'rounded-md p-4',
                  message.isInternal
                    ? 'border-2 border-dashed border-muted-foreground'
                    : message.isStaff
                      ? 'bg-steel sm:ml-12'
                      : 'bg-muted',
                )}
              >
                <p className="flex flex-wrap justify-between gap-x-4">
                  <span className="font-semibold">
                    {message.authorName ?? 'No name'}
                    {message.isInternal && ', note for staff'}
                  </span>
                  <time dateTime={message.createdAt} className="text-muted-foreground">
                    {formatDate(message.createdAt)}
                  </time>
                </p>
                <p className="mt-1 break-words whitespace-pre-line">{message.body}</p>
              </li>
            ))}
          </ol>
          <ReplyForm key={messages.length} ticket={ticket} />
        </div>
      </div>
    </>
  );
}

function ReplyForm({ ticket }: { ticket: AdminTicket }) {
  const { client } = useApi();
  const invalidate = useInvalidate();
  const form = useForm({
    schema: adminTicketReplySchema,
    initial: { message: '', isInternal: false as boolean },
    onSubmit: async (input) => {
      await client.answerTicket(ticket.id, input);
      await invalidate('admin-tickets', 'admin-dashboard');
    },
  });
  const { isInternal } = form.values;
  return (
    <form {...form.formProps} className="mt-8 space-y-4">
      {form.formError && <ProblemNotice message={form.formError} />}
      <TextArea
        label={isInternal ? 'Note for staff' : 'Answer'}
        hint={isInternal ? 'Only staff see it.' : 'They’re told that you answered.'}
        rows={4}
        {...form.field('message')}
      />
      <label className="flex min-h-11 cursor-pointer items-center gap-3">
        <input
          type="checkbox"
          className="size-5 shrink-0 accent-leaf"
          checked={isInternal}
          onChange={(event) => form.setValue('isInternal', event.target.checked)}
        />
        Keep it between staff
      </label>
      <Button type="submit" disabled={form.pending}>
        {form.pending ? 'Sending' : isInternal ? 'Save note' : 'Send answer'}
      </Button>
    </form>
  );
}
