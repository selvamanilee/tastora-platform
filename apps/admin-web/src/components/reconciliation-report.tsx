'use client';

import { useReconciliation } from '@tastora/api-client/react';
import { formatPaise } from '@tastora/schemas';
import type { Reconciliation, ReconciliationIssueKind } from '@tastora/types';
import { QueryView, StatusTag } from '@tastora/ui';
import { formatDate, formatDay } from './format';
import { ReportTag } from './reconciliation-list';

const ISSUE: Record<ReconciliationIssueKind, string> = {
  behind: 'Razorpay had this, but Tastora hadn’t heard of it.',
  amount_differs: 'The amounts are different.',
  missing_there: 'Tastora recorded this, but Razorpay doesn’t list it for the day.',
  not_ours: 'Razorpay received this for something other than a Tastora order.',
};

export function ReconciliationReport({ id }: { id: string }) {
  return (
    <QueryView query={useReconciliation(id)} loadingLabel="Loading report">
      {(report) => <Report report={report} />}
    </QueryView>
  );
}

function Report({ report }: { report: Reconciliation }) {
  const rows = [
    ['Received', report.capturedPaise, report.theirCapturedPaise],
    ['Refunded', report.refundedPaise, report.theirRefundedPaise],
  ] as const;
  return (
    <div className="max-w-3xl">
      <div aria-live="polite">
        <ReportTag report={report} />
      </div>
      <h1 className="display-type mt-3 text-4xl">{formatDay(report.day)}</h1>
      <p className="mt-1 text-muted-foreground">
        {report.requestedBy ? `Asked for by ${report.requestedBy}` : 'Automatic'},{' '}
        {formatDate(report.createdAt)}
      </p>
      {report.status === 'running' && (
        <p className="mt-6">Comparing with Razorpay. This page updates by itself.</p>
      )}
      {report.status === 'failed' && (
        <p className="mt-6">We couldn’t reach Razorpay, or lost it on the way. Compare again.</p>
      )}
      {report.status === 'done' && (
        <>
          <table className="mt-8 w-full border-collapse text-left">
            <thead>
              <tr className="border-b-2 border-foreground">
                <th className="py-2 pr-4">
                  <span className="sr-only">Amount</span>
                </th>
                <th className="py-2 pr-4 text-right">Tastora</th>
                <th className="py-2 pr-4 text-right">Razorpay</th>
                <th className="py-2 text-right">Difference</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {rows.map(([label, ours, theirs]) => (
                <tr key={label} className="border-b border-border">
                  <th className="py-3 pr-4 font-semibold">{label}</th>
                  <td className="py-3 pr-4 text-right">{formatPaise(ours)}</td>
                  <td className="py-3 pr-4 text-right">{formatPaise(theirs)}</td>
                  <td className="py-3 text-right">
                    {ours === theirs ? 'None' : formatPaise(Math.abs(ours - theirs))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-4">Razorpay’s fees with tax: {formatPaise(report.feePaise)}</p>
          <h2 className="mt-10 text-2xl font-bold">What didn’t match</h2>
          {report.issues.length === 0 ? (
            <p className="mt-3">Nothing. Both lists agree.</p>
          ) : (
            <ul className="mt-3 divide-y divide-border border-y border-border">
              {report.issues.map((issue) => (
                <li key={issue.id} className="py-4">
                  <p className="flex flex-wrap items-center gap-x-4 gap-y-1">
                    <StatusTag tone={issue.isFixed ? 'good' : 'bad'}>
                      {issue.isFixed ? 'Added' : 'Look into this'}
                    </StatusTag>
                    <span className="font-semibold break-all">{issue.reference}</span>
                  </p>
                  <p className="mt-1">{ISSUE[issue.kind]}</p>
                  <p className="text-muted-foreground tabular-nums">
                    {[
                      issue.ourPaise !== null && `Tastora ${formatPaise(issue.ourPaise)}`,
                      issue.theirPaise !== null && `Razorpay ${formatPaise(issue.theirPaise)}`,
                    ]
                      .filter(Boolean)
                      .join(', ')}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
