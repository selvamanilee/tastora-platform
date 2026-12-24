'use client';

import { useAdminPayments } from '@tastora/api-client/react';
import { formatPaise } from '@tastora/schemas';
import {
  PAYMENT_PROVIDERS,
  PAYMENT_STATUSES,
  type PaymentProvider,
  type PaymentStatus,
} from '@tastora/types';
import { ButtonLink, QueryView, SelectField, TextField } from '@tastora/ui';
import { useState } from 'react';
import { formatDate } from './format';
import { Pager } from './pager';
import { PAYMENT_LABEL, PaymentTag, PROVIDER_LABEL } from './payment-labels';
import { useSearch } from './use-search';

const PAGE_SIZE = 20;

export function PaymentTable() {
  const [provider, setProvider] = useState<PaymentProvider | ''>('');
  const [status, setStatus] = useState<PaymentStatus | ''>('');
  const { text, setText, search, page, setPage } = useSearch();
  const query = useAdminPayments({
    provider: provider || undefined,
    status: status || undefined,
    search,
    page,
    pageSize: PAGE_SIZE,
  });

  return (
    <>
      <div className="flex flex-wrap items-start gap-6">
        <SelectField
          label="Paid by"
          className="w-40"
          value={provider}
          onChange={(event) => {
            setProvider(event.target.value as PaymentProvider | '');
            setPage(1);
          }}
        >
          <option value="">All</option>
          {PAYMENT_PROVIDERS.map((value) => (
            <option key={value} value={value}>
              {PROVIDER_LABEL[value]}
            </option>
          ))}
        </SelectField>
        <SelectField
          label="Status"
          className="w-44"
          value={status}
          onChange={(event) => {
            setStatus(event.target.value as PaymentStatus | '');
            setPage(1);
          }}
        >
          <option value="">All</option>
          {PAYMENT_STATUSES.map((value) => (
            <option key={value} value={value}>
              {PAYMENT_LABEL[value]}
            </option>
          ))}
        </SelectField>
        <TextField
          label="Search"
          hint="Customer, restaurant, order number or Razorpay reference"
          type="search"
          maxLength={100}
          className="w-full max-w-md"
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
      </div>
      <div className="mt-8">
        <QueryView query={query} loadingLabel="Loading payments">
          {(data) =>
            data.items.length === 0 ? (
              <p>{search || provider || status ? 'No payments match.' : 'No payments yet.'}</p>
            ) : (
              <>
                <div className="relative overflow-x-auto" aria-busy={query.isFetching}>
                  <table className="w-full min-w-[48rem] border-collapse text-left">
                    <thead>
                      <tr className="border-b-2 border-foreground">
                        <th className="py-2 pr-6">Started</th>
                        <th className="py-2 pr-6">Customer</th>
                        <th className="py-2 pr-6">Restaurant</th>
                        <th className="py-2 pr-6">Status</th>
                        <th className="py-2 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.items.map((payment) => (
                        <tr key={payment.id} className="border-b border-border align-top">
                          <td className="py-3 pr-6">
                            <ButtonLink
                              variant="link"
                              href={`/payments/${payment.id}`}
                              className="min-h-0 justify-start text-left"
                            >
                              {formatDate(payment.createdAt)}
                            </ButtonLink>
                          </td>
                          <td className="py-3 pr-6">{payment.customerName ?? 'No name yet'}</td>
                          <td className="py-3 pr-6">{payment.restaurantName}</td>
                          <td className="py-3 pr-6">
                            <PaymentTag status={payment.status} />{' '}
                            {PROVIDER_LABEL[payment.provider]}
                            {payment.failureReason && (
                              <span className="block text-muted-foreground">
                                {payment.failureReason}
                              </span>
                            )}
                          </td>
                          <td className="py-3 text-right tabular-nums">
                            {formatPaise(payment.amountPaise)}
                            {payment.refundedPaise > 0 && (
                              <span className="block text-muted-foreground">
                                {formatPaise(payment.refundedPaise)} refunded
                              </span>
                            )}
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
                  noun="payment"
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
