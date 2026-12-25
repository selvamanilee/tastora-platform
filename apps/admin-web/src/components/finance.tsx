'use client';

import { useFinanceReport } from '@tastora/api-client/admin';
import { useAction, useApi } from '@tastora/api-client/react';
import { formatPaise } from '@tastora/schemas';
import {
  type DayRange,
  type ExportName,
  EXPORTS,
  type FinanceCheck,
  type FinanceReport,
} from '@tastora/types';
import {
  ActionError,
  Button,
  DayRangePicker,
  QueryView,
  ScrollTable,
  Section,
  StatusTag,
  useDayRange,
} from '@tastora/ui';

export function Finance() {
  const { range, setRange } = useDayRange();
  const query = useFinanceReport(range);
  return (
    <>
      <p className="mb-6 max-w-2xl">
        Added up from the orders that ended on these days, and from the payments, refunds and trips
        that belong to them.
      </p>
      <DayRangePicker range={range} onChange={setRange} />
      <div className="mt-9" aria-busy={query.isFetching}>
        <QueryView query={query} loadingLabel="Adding up the report">
          {(report) => <Report report={report} />}
        </QueryView>
      </div>
      <Downloads range={range} />
    </>
  );
}

const CHECK: Record<FinanceCheck, { title: string; expected: string; actual: string }> = {
  bills_paid: {
    title: 'Delivered orders were paid in full',
    expected: 'Bills',
    actual: 'Payments',
  },
  stopped_refunded: {
    title: 'Money for stopped orders went back',
    expected: 'Received',
    actual: 'Refunded',
  },
  cash_collected: {
    title: 'Partners took the cash that was paid',
    expected: 'Cash payments',
    actual: 'Partners’ trips',
  },
  commission_recorded: {
    title: 'Commission matches the rate of each order',
    expected: 'Worked out again',
    actual: 'Recorded',
  },
  settlements_add_up: {
    title: 'Settlements equal the orders in them',
    expected: 'Orders in them',
    actual: 'Settlements',
  },
};

function Report({ report: { orders, money, income, owed, checks } }: { report: FinanceReport }) {
  const wrong = checks.filter(({ expectedPaise, actualPaise }) => expectedPaise !== actualPaise);
  return (
    <>
      <div
        role="status"
        className={`max-w-3xl border-l-4 pl-4 text-lg ${wrong.length ? 'border-destructive' : 'border-leaf'}`}
      >
        <strong>
          {wrong.length === 0
            ? 'The report agrees with the records.'
            : `${wrong.length} of ${checks.length} checks don’t agree. Look at them below.`}
        </strong>
        <p>
          {orders.delivered} delivered, {orders.undelivered} not delivered, {orders.stopped} stopped
        </p>
      </div>
      <div className="grid gap-x-12 xl:grid-cols-2">
        <Section title="Where the money went">
          <dl>
            <Line label="Paid online" paise={money.onlinePaise} />
            <Line label="Paid in cash" paise={money.cashPaise} />
            <Line label="Customers paid" paise={money.receivedPaise} isTotal />
            <Line label="Sent back to customers" paise={money.refundsPaise} />
            <Line label="Restaurants" paise={money.restaurantsPaise} />
            <Line label="Delivery partners" paise={money.partnersPaise} />
            <Line label="Tax to hand over" paise={money.taxPaise} />
            <Line label="Razorpay’s fees" paise={money.gatewayPaise} />
            <Line label="Left for Tastora" paise={money.tastoraPaise} isTotal />
          </dl>
        </Section>
        <Section title="How Tastora’s part comes about">
          <dl>
            <Line label="Commission" paise={income.commissionPaise} />
            <Line label="Delivery fees" paise={income.deliveryFeesPaise} />
            <Line label="Platform fees" paise={income.platformFeesPaise} />
            <Line label="Coupons" paise={income.discountsPaise} />
            <Line label="Pay for delivery partners" paise={income.partnerPayPaise} />
            <Line label="Razorpay’s fees" paise={income.gatewayFeesPaise} />
            <Line label="Refunds for delivered orders" paise={income.refundsPaise} />
            <Line label="Kept from orders that failed" paise={income.undeliveredPaise} />
            <Line label="Adjustments for restaurants" paise={income.adjustmentsPaise} />
            <Line
              label="Left for Tastora"
              paise={Object.values(income).reduce((sum, paise) => sum + paise, 0)}
              isTotal
            />
          </dl>
        </Section>
      </div>
      <Section title="Checks" hint="Each amount is worked out twice, from different records.">
        <ScrollTable label="Checks">
          <table className="w-full min-w-[44rem] border-collapse text-left">
            <thead>
              <tr className="border-b-2 border-foreground">
                <th className="py-2 pr-6">Check</th>
                <th className="py-2 pr-6">Result</th>
                <th className="py-2 pr-6 text-right">Should be</th>
                <th className="py-2 text-right">Is</th>
              </tr>
            </thead>
            <tbody>
              {checks.map(({ check, expectedPaise, actualPaise }) => {
                const { title, expected, actual } = CHECK[check];
                const isRight = expectedPaise === actualPaise;
                return (
                  <tr key={check} className="border-b border-border align-top">
                    <td className="py-3 pr-6">{title}</td>
                    <td className="py-3 pr-6">
                      <StatusTag tone={isRight ? 'good' : 'bad'}>
                        {isRight
                          ? 'Agrees'
                          : `${formatPaise(Math.abs(expectedPaise - actualPaise))} apart`}
                      </StatusTag>
                    </td>
                    <td className="py-3 pr-6 text-right tabular-nums">
                      {formatPaise(expectedPaise)}
                      <span className="block text-muted-foreground">{expected}</span>
                    </td>
                    <td className="py-3 text-right tabular-nums">
                      {formatPaise(actualPaise)}
                      <span className="block text-muted-foreground">{actual}</span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </ScrollTable>
      </Section>
      <Section title="Owed right now" hint="At this moment, whatever days you chose.">
        <dl className="max-w-xl">
          <Line label="To restaurants" paise={owed.restaurantsPaise} />
          <Line label="Of which in settlements waiting to be paid" paise={owed.settlementsPaise} />
          <Line label="To delivery partners" paise={owed.partnersPaise} />
          <Line label="By delivery partners, in cash" paise={owed.cashHeldPaise} />
        </dl>
      </Section>
    </>
  );
}

const Line = ({ label, paise, isTotal }: { label: string; paise: number; isTotal?: boolean }) => (
  <div
    className={`flex justify-between gap-6 py-2 ${isTotal ? 'mb-3 border-t-2 border-foreground text-lg font-bold' : 'border-b border-border'}`}
  >
    <dt>{label}</dt>
    <dd className="tabular-nums">{formatPaise(paise)}</dd>
  </div>
);

const EXPORT: Record<ExportName, string> = {
  orders: 'Orders',
  payments: 'Payments',
  refunds: 'Refunds',
  settlements: 'Settlements',
  transfers: 'Payments with delivery partners',
};

function Downloads({ range }: { range: DayRange }) {
  const { client } = useApi();
  const { run, pending, error } = useAction();
  const download = (name: ExportName) =>
    run(async () => {
      const csv = await client.exportCsv(name, range);
      // Excel needs the mark at the start to show ₹ and Indian names. Reading the text dropped it.
      const url = URL.createObjectURL(
        new Blob(['\uFEFF', csv.replace(/^\uFEFF/, '')], { type: 'text/csv;charset=utf-8' }),
      );
      const link = document.createElement('a');
      link.href = url;
      link.download = `tastora-${name}-${range.from}-to-${range.to}.csv`;
      link.click();
      // Later, because some browsers read it only after this function ends.
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    });
  return (
    <Section
      title="Download"
      hint="The records of these days as CSV files, for a spreadsheet or your accountant. Each download goes into the audit log."
    >
      <div className="flex flex-wrap gap-4">
        {EXPORTS.map((name) => (
          <Button
            key={name}
            variant="outline"
            disabled={pending}
            aria-label={`Download ${EXPORT[name].toLowerCase()}`}
            onClick={() => download(name)}
          >
            {EXPORT[name]}
          </Button>
        ))}
      </div>
      <p role="status" className="mt-3">
        {pending && 'Preparing your file'}
      </p>
      <ActionError message={error} />
    </Section>
  );
}
