'use client';

import { useApi, useInvalidate, useTickets } from '@tastora/api-client/react';
import { createTicketSchema, formatOrderNumber } from '@tastora/schemas';
import { TICKET_TOPICS, type TicketTopic } from '@tastora/types';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Button, ButtonLink } from '../components/button';
import { PageTitle } from '../components/page-parts';
import { Pager } from '../components/pager';
import { ProblemNotice } from '../components/problem-notice';
import { QueryView } from '../components/query-view';
import { SelectField, TextArea, TextField } from '../components/text-field';
import { formatDateTime } from '../dates';
import { useForm } from '../use-form';
import { TicketStatusTag, TOPIC_LABEL } from './ticket-status';

const PAGE_SIZE = 10;

/** Where the “Get help” link of an order leads. */
export const helpWithOrder = (order: { id: string; number: number }): string =>
  `/support?order=${order.id}&number=${order.number}`;

/** Questions to Tastora: what someone asked in this app, and a form to ask more. */
export function SupportPage() {
  const params = useSearchParams();
  const orderId = params.get('order');
  const orderNumber = Number(params.get('number'));
  const [asking, setAsking] = useState(orderId !== null);
  const [page, setPage] = useState(1);
  const query = useTickets({ page, pageSize: PAGE_SIZE });

  return (
    <>
      <PageTitle action={!asking && <Button onClick={() => setAsking(true)}>Ask for help</Button>}>
        Help
      </PageTitle>
      {asking && (
        <AskForm
          order={orderId ? { id: orderId, number: orderNumber } : null}
          onCancel={() => setAsking(false)}
        />
      )}
      <QueryView query={query} loadingLabel="Loading your questions">
        {({ items, total }) =>
          items.length === 0 ? (
            !asking && (
              <p className="max-w-xl text-lg">
                Something wrong with an order, a payment or your account? Ask us, and the answer
                appears here.
              </p>
            )
          ) : (
            <section aria-labelledby="questions">
              {asking && (
                <h2 id="questions" className="mb-3 text-2xl font-bold">
                  Earlier questions
                </h2>
              )}
              <ul
                aria-label="Your questions"
                aria-busy={query.isFetching}
                className="max-w-3xl divide-y divide-border border-y border-border"
              >
                {items.map((ticket) => (
                  <li key={ticket.id} className="py-4">
                    <TicketStatusTag status={ticket.status} />
                    <p className="mt-1.5 text-lg">
                      <ButtonLink
                        variant="link"
                        href={`/support/${ticket.id}`}
                        className="min-h-0 justify-start text-left break-words"
                      >
                        {ticket.subject}
                      </ButtonLink>
                    </p>
                    <p className="text-muted-foreground">
                      {ticket.orderNumber && `Order ${formatOrderNumber(ticket.orderNumber)}, `}
                      {formatDateTime(ticket.lastMessageAt)}
                    </p>
                  </li>
                ))}
              </ul>
              <Pager
                total={total}
                page={page}
                pageSize={PAGE_SIZE}
                noun="question"
                onPage={setPage}
              />
            </section>
          )
        }
      </QueryView>
    </>
  );
}

function AskForm({
  order,
  onCancel,
}: {
  order: { id: string; number: number } | null;
  onCancel: () => void;
}) {
  const { client } = useApi();
  const router = useRouter();
  const invalidate = useInvalidate();
  const form = useForm({
    schema: createTicketSchema,
    initial: {
      topic: (order ? 'order' : '') as TicketTopic,
      subject: '',
      message: '',
    },
    prepare: (values) => ({ ...values, orderId: order?.id ?? null }),
    onSubmit: async (input) => {
      const ticket = await client.createTicket(input);
      await invalidate('tickets');
      router.push(`/support/${ticket.id}`);
    },
  });
  return (
    <form {...form.formProps} className="mb-12 max-w-xl space-y-6">
      {order && order.number > 0 && (
        <p className="text-lg">
          About order <strong className="tabular-nums">{formatOrderNumber(order.number)}</strong>
        </p>
      )}
      {form.formError && <ProblemNotice message={form.formError} />}
      <SelectField label="What is it about?" className="max-w-xs" {...form.field('topic')}>
        <option value="" disabled>
          Choose
        </option>
        {TICKET_TOPICS.map((topic) => (
          <option key={topic} value={topic}>
            {TOPIC_LABEL[topic]}
          </option>
        ))}
      </SelectField>
      <TextField
        label="In a few words"
        hint="Such as “A dish was missing”"
        maxLength={120}
        {...form.field('subject')}
      />
      <TextArea
        label="What happened?"
        hint="Please leave out card numbers and passwords. We never need them."
        rows={5}
        {...form.field('message')}
      />
      <div className="flex items-center gap-6">
        <Button type="submit" disabled={form.pending}>
          {form.pending ? 'Sending' : 'Send question'}
        </Button>
        <Button variant="link" onClick={onCancel} disabled={form.pending}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
