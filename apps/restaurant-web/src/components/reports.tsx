'use client';

import { useRestaurantAnalytics } from '@tastora/api-client/react';
import { formatPaise } from '@tastora/schemas';
import type { RestaurantAnalytics } from '@tastora/types';
import {
  DayChart,
  DayRangePicker,
  Figure,
  Figures,
  PageTitle,
  QueryView,
  Section,
  useDayRange,
} from '@tastora/ui';

/** What the restaurant sold and earned. */
export function Reports() {
  const { range, setRange } = useDayRange();
  const query = useRestaurantAnalytics(range);
  return (
    <>
      <PageTitle>Reports</PageTitle>
      <DayRangePicker range={range} onChange={setRange} />
      <div className="mt-9" aria-busy={query.isFetching}>
        <QueryView query={query} loadingLabel="Loading your report">
          {(report) => <Report report={report} />}
        </QueryView>
      </div>
    </>
  );
}

function Report({ report }: { report: RestaurantAnalytics }) {
  const { days, delivered, stopped, topDishes } = report;
  const average = delivered ? Math.round(report.foodPaise / delivered) : 0;
  return (
    <>
      <Figures>
        <Figure label="You earned">{formatPaise(report.earningPaise)}</Figure>
        <Figure label="Orders delivered">{delivered}</Figure>
        <Figure label="Average food order">{delivered ? formatPaise(average) : 'None yet'}</Figure>
        <Figure label="Orders you couldn’t take">{stopped}</Figure>
      </Figures>
      <div className="mt-12 grid gap-12 lg:grid-cols-2">
        <DayChart
          title="Food sales"
          days={days.map(({ day, foodPaise }) => ({ day, value: foodPaise }))}
          format={formatPaise}
          smallest={100_000}
        />
        <DayChart
          title="Orders"
          days={days.map(({ day, delivered: value }) => ({ day, value }))}
          format={String}
          smallest={10}
        />
      </div>
      <div className="grid gap-x-12 lg:grid-cols-2">
        <Section title="How your earnings add up">
          <dl className="max-w-md">
            <Line label="Food" paise={report.foodPaise} />
            <Line label="Packaging" paise={report.packagingFeePaise} />
            <Line label="Tastora’s commission" paise={-report.commissionPaise} />
            {report.adjustmentsPaise !== 0 && (
              <Line label="Adjustments" paise={report.adjustmentsPaise} />
            )}
            <Line label="You earned" paise={report.earningPaise} isTotal />
          </dl>
          <p className="mt-4 max-w-md text-muted-foreground">
            Food is counted before any coupon. Tastora pays for those.
          </p>
        </Section>
        <Section title="Dishes that sold most">
          {topDishes.length === 0 ? (
            <p>Nothing was delivered on these days.</p>
          ) : (
            <ol className="divide-y divide-border border-y border-border">
              {topDishes.map(({ name, quantity, salesPaise }) => (
                <li key={name} className="flex justify-between gap-6 py-2.5">
                  <span className="min-w-0 break-words">
                    <strong className="tabular-nums">{quantity} ×</strong> {name}
                  </span>
                  <span className="tabular-nums">{formatPaise(salesPaise)}</span>
                </li>
              ))}
            </ol>
          )}
        </Section>
      </div>
    </>
  );
}

const Line = ({ label, paise, isTotal }: { label: string; paise: number; isTotal?: boolean }) => (
  <div
    className={`flex justify-between gap-6 py-2 ${isTotal ? 'border-t-2 border-foreground text-lg font-bold' : ''}`}
  >
    <dt>{label}</dt>
    <dd className="tabular-nums">{formatPaise(paise)}</dd>
  </div>
);
