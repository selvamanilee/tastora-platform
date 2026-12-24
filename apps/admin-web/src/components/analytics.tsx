'use client';

import { useAnalytics } from '@tastora/api-client/admin';
import { formatPaise } from '@tastora/schemas';
import type { Analytics } from '@tastora/types';
import {
  ButtonLink,
  DayChart,
  DayRangePicker,
  Figure,
  Figures,
  QueryView,
  Section,
  useCan,
  useDayRange,
} from '@tastora/ui';
import { ORDER_LABEL } from './order-labels';

export function AnalyticsReport() {
  const { range, setRange } = useDayRange();
  const query = useAnalytics(range);
  return (
    <>
      <DayRangePicker range={range} onChange={setRange} />
      <div className="mt-9" aria-busy={query.isFetching}>
        <QueryView query={query} loadingLabel="Loading analytics">
          {(report) => <Report report={report} />}
        </QueryView>
      </div>
    </>
  );
}

function Report({ report }: { report: Analytics }) {
  const canSeeRestaurants = useCan()('restaurants:read');
  const { days, outcomes, topRestaurants } = report;
  const sum = (key: 'delivered' | 'salesPaise') => days.reduce((total, d) => total + d[key], 0);
  const [delivered, sales] = [sum('delivered'), sum('salesPaise')];
  const placed = outcomes.reduce((total, { count }) => total + count, 0);
  return (
    <>
      <Figures>
        <Figure label="Sales">{formatPaise(sales)}</Figure>
        <Figure label="Orders delivered">{delivered}</Figure>
        <Figure label="Average order">
          {delivered ? formatPaise(Math.round(sales / delivered)) : 'None yet'}
        </Figure>
        <Figure label="From order to door">
          {report.averageMinutes === null ? 'None yet' : `${Math.round(report.averageMinutes)} min`}
        </Figure>
        <Figure label="People who ordered">{report.activeCustomers}</Figure>
        <Figure label="New customers">{report.newCustomers}</Figure>
      </Figures>
      <div className="mt-12 grid gap-12 xl:grid-cols-2">
        <DayChart
          title="Sales"
          days={days.map(({ day, salesPaise }) => ({ day, value: salesPaise }))}
          format={formatPaise}
          smallest={100_000}
        />
        <DayChart
          title="Orders delivered"
          days={days.map(({ day, delivered: value }) => ({ day, value }))}
          format={String}
          smallest={10}
        />
      </div>
      <div className="grid gap-x-12 xl:grid-cols-2">
        <Section title="Restaurants that sold most">
          {topRestaurants.length === 0 ? (
            <p>Nothing was delivered on these days.</p>
          ) : (
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b-2 border-foreground">
                  <th className="py-2 pr-6">Restaurant</th>
                  <th className="py-2 pr-6 text-right">Orders</th>
                  <th className="py-2 text-right">Sales</th>
                </tr>
              </thead>
              <tbody>
                {topRestaurants.map(({ id, name, delivered: count, salesPaise }) => (
                  <tr key={id} className="border-b border-border">
                    <td className="py-2.5 pr-6">
                      {canSeeRestaurants ? (
                        <ButtonLink
                          variant="link"
                          href={`/restaurants/${id}`}
                          className="min-h-0 justify-start text-left"
                        >
                          {name}
                        </ButtonLink>
                      ) : (
                        name
                      )}
                    </td>
                    <td className="py-2.5 pr-6 text-right tabular-nums">{count}</td>
                    <td className="py-2.5 text-right tabular-nums">{formatPaise(salesPaise)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Section>
        <Section title="What became of the orders">
          {placed === 0 ? (
            <p>Nobody ordered on these days.</p>
          ) : (
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b-2 border-foreground">
                  <th className="py-2 pr-6">Now</th>
                  <th className="py-2 pr-6 text-right">Orders</th>
                  <th className="py-2 text-right">Share</th>
                </tr>
              </thead>
              <tbody>
                {outcomes.map(({ status, count }) => (
                  <tr key={status} className="border-b border-border">
                    <td className="py-2.5 pr-6">{ORDER_LABEL[status]}</td>
                    <td className="py-2.5 pr-6 text-right tabular-nums">{count}</td>
                    <td className="py-2.5 text-right tabular-nums">
                      {Math.round((count / placed) * 100)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Section>
      </div>
    </>
  );
}
