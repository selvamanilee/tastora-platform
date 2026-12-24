'use client';

import { useAction, useApi, useInvalidate, useRestaurantOrders } from '@tastora/api-client/react';
import { formatOrderNumber, stopOrderSchema } from '@tastora/schemas';
import {
  type KitchenStep,
  type OrderStatus,
  RESTAURANT_REASONS,
  type RestaurantOrder,
} from '@tastora/types';
import {
  ActionError,
  Button,
  Dialog,
  NewsList,
  ProblemNotice,
  QueryView,
  SelectField,
  Switch,
  useChime,
  useForm,
} from '@tastora/ui';
import { useState } from 'react';
import { describeRider, DishLines, formatTime, OrdersNav, REASON_LABEL } from './order-parts';

/** Everything the kitchen is working on. One hundred orders is more than any kitchen has at once. */
export const QUEUE = { stage: 'active', page: 1, pageSize: 100 } as const;

const COLUMNS: { status: OrderStatus; title: string; empty: string }[] = [
  { status: 'placed', title: 'New', empty: 'New orders appear here by themselves.' },
  { status: 'accepted', title: 'To cook', empty: 'Nothing is waiting to be cooked.' },
  { status: 'preparing', title: 'Cooking', empty: 'Nothing is being cooked.' },
  { status: 'ready', title: 'Ready', empty: 'Nothing is waiting to be collected.' },
];
const NEXT: Partial<Record<OrderStatus, { step: KitchenStep; label: string }>> = {
  accepted: { step: 'preparing', label: 'Start cooking' },
  preparing: { step: 'ready', label: 'Mark as ready' },
};
const PREP_MINUTES = [10, 15, 20, 30, 45, 60, 90];

export function KitchenBoard() {
  const query = useRestaurantOrders(QUEUE);
  const waiting = query.data?.items.filter(({ status }) => status === 'placed') ?? [];
  const chime = useChime(query.data && waiting.map(({ id }) => id));
  return (
    <>
      <OrdersNav current="queue" />
      <div className="mb-6 flex items-center gap-3">
        <span>Sound for new orders</span>
        <Switch
          checked={chime.isOn}
          label="Sound for new orders"
          text={chime.isOn ? 'On' : 'Off'}
          onChange={chime.toggle}
        />
      </div>
      {query.data && <NewsList except={waiting.map(({ id }) => id)} />}
      {query.data && query.error && (
        <div className="mb-6">
          <ProblemNotice message="We’ve lost the connection, so new orders may be missing here. We’ll keep trying." />
        </div>
      )}
      <QueryView query={query} loadingLabel="Loading orders">
        {({ items }) => <Columns orders={items} />}
      </QueryView>
    </>
  );
}

function Columns({ orders }: { orders: RestaurantOrder[] }) {
  const hasBranches = new Set(orders.map(({ branchId }) => branchId)).size > 1;
  return (
    <div className="grid items-start gap-x-6 gap-y-9 md:grid-cols-2 xl:grid-cols-4">
      {COLUMNS.map(({ status, title, empty }) => {
        const own = orders.filter((order) => order.status === status);
        return (
          <section key={status} aria-labelledby={status}>
            <h2
              id={status}
              className="flex items-baseline justify-between border-b-4 border-leaf pb-1 text-xl font-bold"
            >
              {title}
              <span className="tabular-nums">{own.length}</span>
            </h2>
            {own.length === 0 ? (
              <p className="mt-3 text-muted-foreground">{empty}</p>
            ) : (
              <ul className="mt-4 space-y-4">
                {own.map((order) => (
                  <Ticket key={order.id} order={order} showBranch={hasBranches} />
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}

function Ticket({ order, showBranch }: { order: RestaurantOrder; showBranch: boolean }) {
  const { id, number, status, customerName, branchName, placedAt, answerBy, readyBy } = order;
  const { client } = useApi();
  const invalidate = useInvalidate();
  const { run, pending, error } = useAction();
  const [minutes, setMinutes] = useState(20);
  const [stopping, setStopping] = useState(false);
  const isNew = status === 'placed';
  const next = NEXT[status];
  // Also after a refusal: someone else may have changed the order.
  const act = (work: () => Promise<unknown>) =>
    run(() => work().finally(() => invalidate('restaurant-orders', 'notifications')));

  return (
    <li
      aria-label={`Order ${formatOrderNumber(number)}`}
      className={`rounded-md border-2 p-4 ${isNew ? 'border-turmeric bg-turmeric/15' : 'border-border bg-white'}`}
    >
      <p className="flex flex-wrap items-baseline justify-between gap-x-3 text-lg font-bold">
        <span className="tabular-nums">{formatOrderNumber(number)}</span>
        {customerName && <span className="min-w-0 truncate font-semibold">{customerName}</span>}
      </p>
      <p className="mb-3">
        {answerBy
          ? `Answer by ${formatTime(answerBy)}`
          : readyBy && status !== 'ready'
            ? `Ready by ${formatTime(readyBy)}`
            : `Ordered at ${formatTime(placedAt)}`}
        {showBranch && <span className="block text-muted-foreground">{branchName}</span>}
      </p>
      <DishLines lines={order.lines} />
      {(status === 'ready' || order.rider) && (
        <p className="mt-4 border-t border-border pt-3">{describeRider(order)}</p>
      )}
      <div className="mt-4 space-y-3">
        {isNew && (
          <>
            <SelectField
              label="Ready in"
              value={minutes}
              onChange={(event) => setMinutes(Number(event.target.value))}
            >
              {PREP_MINUTES.map((value) => (
                <option key={value} value={value}>
                  {value} minutes
                </option>
              ))}
            </SelectField>
            <Button
              className="w-full"
              disabled={pending}
              onClick={() => act(() => client.acceptOrder(id, { prepMinutes: minutes }))}
            >
              {pending ? 'Accepting' : 'Accept'}
            </Button>
          </>
        )}
        {next && (
          <Button
            className="w-full"
            disabled={pending}
            onClick={() => act(() => client.advanceOrder(id, next.step))}
          >
            {pending ? 'Saving' : next.label}
          </Button>
        )}
        <Button
          variant="link"
          className="w-full"
          disabled={pending}
          onClick={() => setStopping(true)}
        >
          {isNew ? 'Turn down' : 'Cancel order'}
        </Button>
        <ActionError message={error} />
      </div>
      {stopping && (
        <Dialog
          title={`${isNew ? 'Turn down' : 'Cancel'} order ${formatOrderNumber(number)}?`}
          onClose={() => setStopping(false)}
        >
          {(close) => <StopForm order={order} onDone={close} />}
        </Dialog>
      )}
    </li>
  );
}

function StopForm({ order, onDone }: { order: RestaurantOrder; onDone: () => void }) {
  const { client } = useApi();
  const invalidate = useInvalidate();
  const isNew = order.status === 'placed';
  const form = useForm({
    schema: stopOrderSchema,
    initial: { reason: '' },
    onSubmit: async (input) => {
      await (isNew ? client.rejectOrder(order.id, input) : client.stopOrder(order.id, input));
      onDone();
      await invalidate('restaurant-orders');
    },
  });
  return (
    <form {...form.formProps} className="mt-4 space-y-5">
      <p>The customer sees your reason and gets back everything they paid.</p>
      {form.formError && <ProblemNotice message={form.formError} />}
      <SelectField label="Reason" {...form.field('reason')}>
        <option value="">Choose a reason</option>
        {RESTAURANT_REASONS.map((reason) => (
          <option key={reason} value={reason}>
            {REASON_LABEL[reason]}
          </option>
        ))}
      </SelectField>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <Button type="submit" disabled={form.pending}>
          {form.pending ? 'Saving' : isNew ? 'Turn down order' : 'Cancel order'}
        </Button>
        <Button variant="link" onClick={onDone} disabled={form.pending}>
          Keep it
        </Button>
      </div>
    </form>
  );
}
