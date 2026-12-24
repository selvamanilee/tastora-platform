'use client';

import { useApi, useAuth, useInvalidate, useReconciliations } from '@tastora/api-client/react';
import { formatPaise, reconcileSchema } from '@tastora/schemas';
import type { ReconciliationSummary } from '@tastora/types';
import {
  Button,
  ButtonLink,
  ProblemNotice,
  QueryView,
  StatusTag,
  TextField,
  useForm,
} from '@tastora/ui';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { formatDate, formatDay } from './format';
import { Pager } from './pager';

const PAGE_SIZE = 20;
const INDIA_OFFSET_MS = 5.5 * 60 * 60_000;
const todayInIndia = () => new Date(Date.now() + INDIA_OFFSET_MS).toISOString().slice(0, 10);

export function ReconciliationList() {
  const auth = useAuth();
  const [page, setPage] = useState(1);
  const query = useReconciliations({ page, pageSize: PAGE_SIZE });
  const canCheck = auth.status === 'signed-in' && auth.user.permissions.includes('payments:manage');

  return (
    <>
      <p className="mb-6 max-w-2xl">
        Every night, Tastora compares the day before with Razorpay’s own list. News that got lost is
        added, and anything else that doesn’t match is listed for you.
      </p>
      {canCheck && <CheckForm />}
      <div className="mt-8">
        <QueryView query={query} loadingLabel="Loading reports">
          {(data) =>
            data.items.length === 0 ? (
              <p>No reports yet.</p>
            ) : (
              <>
                <div className="relative overflow-x-auto" aria-busy={query.isFetching}>
                  <table className="w-full min-w-[44rem] border-collapse text-left">
                    <thead>
                      <tr className="border-b-2 border-foreground">
                        <th className="py-2 pr-6">Day</th>
                        <th className="py-2 pr-6">Result</th>
                        <th className="py-2 pr-6 text-right">Received</th>
                        <th className="py-2 text-right">Refunded</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.items.map((report) => (
                        <tr key={report.id} className="border-b border-border align-top">
                          <td className="py-3 pr-6">
                            <ButtonLink
                              variant="link"
                              href={`/payments/reconciliation/${report.id}`}
                              className="min-h-0 justify-start text-left"
                            >
                              {formatDay(report.day)}
                            </ButtonLink>
                            <span className="block text-muted-foreground">
                              {report.requestedBy ?? 'Automatic'}, {formatDate(report.createdAt)}
                            </span>
                          </td>
                          <td className="py-3 pr-6">
                            <ReportTag report={report} />
                          </td>
                          <td className="py-3 pr-6 text-right tabular-nums">
                            {formatPaise(report.capturedPaise)}
                          </td>
                          <td className="py-3 text-right tabular-nums">
                            {formatPaise(report.refundedPaise)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <Pager
                  total={data.total}
                  page={page}
                  pageSize={PAGE_SIZE}
                  noun="report"
                  onPage={setPage}
                />
              </>
            )
          }
        </QueryView>
      </div>
    </>
  );
}

export function ReportTag({ report }: { report: ReconciliationSummary }) {
  const { status, openCount, fixedCount } = report;
  if (status === 'running') return <StatusTag tone="waiting">Comparing</StatusTag>;
  if (status === 'failed') return <StatusTag tone="bad">Didn’t finish</StatusTag>;
  if (openCount) return <StatusTag tone="bad">{openCount} to look into</StatusTag>;
  return (
    <StatusTag tone="good">{fixedCount ? `Matches, ${fixedCount} added` : 'Matches'}</StatusTag>
  );
}

function CheckForm() {
  const { client } = useApi();
  const router = useRouter();
  const invalidate = useInvalidate();
  const form = useForm({
    schema: reconcileSchema,
    initial: { day: todayInIndia() },
    errorFields: { DAY_AHEAD: 'day' },
    onSubmit: async (input) => {
      const { id } = await client.reconcile(input);
      void invalidate('admin-reconciliations');
      router.push(`/payments/reconciliation/${id}`);
    },
  });
  return (
    <form {...form.formProps} className="space-y-4">
      {form.formError && <ProblemNotice message={form.formError} />}
      <div className="flex flex-wrap items-end gap-4">
        <TextField
          label="Check a day"
          type="date"
          max={todayInIndia()}
          className="w-52"
          {...form.field('day')}
        />
        <Button type="submit" variant="outline" disabled={form.pending}>
          {form.pending ? 'Starting' : 'Compare with Razorpay'}
        </Button>
      </div>
    </form>
  );
}
