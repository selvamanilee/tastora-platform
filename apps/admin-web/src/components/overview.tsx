'use client';

import { useDashboard } from '@tastora/api-client/admin';
import { formatPaise } from '@tastora/schemas';
import type { Activity, Dashboard, WorkKind } from '@tastora/types';
import { Figure, Figures, PageTitle, QueryView, Section } from '@tastora/ui';
import Link from 'next/link';

const WORK: Record<WorkKind, { one: string; many: string; href: string }> = {
  orders_late: { one: 'order is late', many: 'orders are late', href: '/orders?view=late' },
  orders_undelivered: {
    one: 'order couldn’t be delivered, and its money isn’t sorted out',
    many: 'orders couldn’t be delivered, and their money isn’t sorted out',
    href: '/orders?view=undelivered',
  },
  tickets_open: {
    one: 'question waits for an answer',
    many: 'questions wait for an answer',
    href: '/support',
  },
  refunds_failed: {
    one: 'refund failed',
    many: 'refunds failed',
    href: '/payments/refunds?status=failed',
  },
  restaurants_in_review: {
    one: 'restaurant wants to join',
    many: 'restaurants want to join',
    href: '/restaurants',
  },
  partners_in_review: {
    one: 'delivery partner wants to join',
    many: 'delivery partners want to join',
    href: '/delivery-partners',
  },
  settlements_pending: {
    one: 'settlement has to be paid',
    many: 'settlements have to be paid',
    href: '/settlements?status=pending',
  },
};

/** What needs someone now, and how the day is going. */
export function Overview() {
  return (
    <>
      <PageTitle>Overview</PageTitle>
      <QueryView query={useDashboard()} loadingLabel="Loading the overview">
        {(dashboard) => <Content {...dashboard} />}
      </QueryView>
    </>
  );
}

function Content({ work, now, today, yesterday }: Dashboard) {
  const waiting = work.filter(({ count }) => count > 0);
  return (
    <>
      <section aria-labelledby="waiting">
        <h2 id="waiting" className="text-2xl font-bold">
          Waiting for you
        </h2>
        {waiting.length === 0 ? (
          <p className="mt-3 text-lg">Nothing right now.</p>
        ) : (
          <ul className="mt-3 max-w-2xl divide-y divide-border border-y border-border">
            {waiting.map(({ kind, count }) => (
              <li key={kind}>
                <Link
                  href={WORK[kind].href}
                  className="flex min-h-14 items-center gap-4 py-2 text-lg hover:bg-muted"
                >
                  <strong className="display-type min-w-12 text-right text-2xl tabular-nums">
                    {count}
                  </strong>
                  <span className="underline underline-offset-4">
                    {count === 1 ? WORK[kind].one : WORK[kind].many}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
      {now && (
        <Section title="Right now">
          <Figures>
            <Figure label="Orders under way">{now.activeOrders}</Figure>
            <Figure label="Restaurants open">{now.restaurantsOpen}</Figure>
            <Figure label="Delivery partners online">{now.partnersOnline}</Figure>
          </Figures>
        </Section>
      )}
      {today && <Today today={today} yesterday={yesterday} />}
    </>
  );
}

function Today({ today, yesterday }: { today: Activity; yesterday: Activity | null }) {
  const before = (value: string | number | undefined) =>
    value === undefined ? undefined : `Yesterday ${value}`;
  return (
    <Section title="Today">
      <Figures>
        <Figure label="Orders placed" note={before(yesterday?.placed)}>
          {today.placed}
        </Figure>
        <Figure label="Delivered" note={before(yesterday?.delivered)}>
          {today.delivered}
        </Figure>
        <Figure
          label="Sales"
          note={before(yesterday ? formatPaise(yesterday.salesPaise) : undefined)}
        >
          {formatPaise(today.salesPaise)}
        </Figure>
      </Figures>
    </Section>
  );
}
