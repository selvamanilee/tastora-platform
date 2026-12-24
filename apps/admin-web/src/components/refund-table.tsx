'use client';

import { useRefunds } from '@tastora/api-client/react';
import { formatPaise } from '@tastora/schemas';
import { REFUND_STATUSES, type RefundStatus } from '@tastora/types';
import { ButtonLink, QueryView, SelectField } from '@tastora/ui';
import { useState } from 'react';
import { formatDate } from './format';
import { Pager } from './pager';
import { REASON_LABEL, REFUND_LABEL, RefundTag } from './payment-labels';

const PAGE_SIZE = 20;

export function RefundTable() {
  const [status, setStatus] = useState<RefundStatus | ''>('');
  const [page, setPage] = useState(1);
  const query = useRefunds({ status: status || undefined, page, pageSize: PAGE_SIZE });

  return (
    <>
      <p className="mb-6 max-w-2xl">
        To refund a payment, open it from Payments. A refund that failed can be sent again from
        there.
      </p>
      <SelectField
        label="Status"
        className="w-52"
        value={status}
        onChange={(event) => {
          setStatus(event.target.value as RefundStatus | '');
          setPage(1);
        }}
      >
        <option value="">All</option>
        {REFUND_STATUSES.map((value) => (
          <option key={value} value={value}>
            {REFUND_LABEL[value]}
          </option>
        ))}
      </SelectField>
      <div className="mt-8">
        <QueryView query={query} loadingLabel="Loading refunds">
          {(data) =>
            data.items.length === 0 ? (
              <p>{status ? 'No refunds with this status.' : 'No refunds yet.'}</p>
            ) : (
              <>
                <div className="relative overflow-x-auto" aria-busy={query.isFetching}>
                  <table className="w-full min-w-[46rem] border-collapse text-left">
                    <thead>
                      <tr className="border-b-2 border-foreground">
                        <th className="py-2 pr-6">Payment</th>
                        <th className="py-2 pr-6">Why</th>
                        <th className="py-2 pr-6">Status</th>
                        <th className="py-2 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.items.map((refund) => (
                        <tr key={refund.id} className="border-b border-border align-top">
                          <td className="py-3 pr-6">
                            <ButtonLink
                              variant="link"
                              href={`/payments/${refund.paymentId}`}
                              className="min-h-0 justify-start text-left"
                            >
                              {refund.restaurantName}
                            </ButtonLink>
                            <span className="block text-muted-foreground">
                              {formatDate(refund.createdAt)}
                            </span>
                          </td>
                          <td className="py-3 pr-6">
                            {refund.note || REASON_LABEL[refund.reason]}
                            {refund.requestedBy && (
                              <span className="block text-muted-foreground">
                                {refund.requestedBy}
                              </span>
                            )}
                          </td>
                          <td className="py-3 pr-6">
                            <RefundTag status={refund.status} />
                            {refund.failureReason && (
                              <span className="mt-1 block">{refund.failureReason}</span>
                            )}
                          </td>
                          <td className="py-3 text-right tabular-nums">
                            {formatPaise(refund.amountPaise)}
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
                  noun="refund"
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
