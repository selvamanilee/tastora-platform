'use client';

import { useCoupons } from '@tastora/api-client/admin';
import { useAction, useApi, useInvalidate } from '@tastora/api-client/react';
import { createCouponSchema, formatPaise, parseRupees } from '@tastora/schemas';
import type { Coupon, CouponKind } from '@tastora/types';
import {
  Button,
  Dialog,
  Pager,
  ProblemNotice,
  QueryView,
  SelectField,
  Switch,
  TextField,
  useForm,
} from '@tastora/ui';
import { useState } from 'react';
import { Filters, FilterSelect, SearchField } from './data-table';
import { formatDate, toNumber } from './format';
import { PAGE_SIZE, useTable } from './use-table';

export function CouponList() {
  const { client } = useApi();
  const invalidate = useInvalidate();
  const table = useTable({ isActive: '' as 'true' | 'false' | '' });
  const query = useCoupons(table.query);
  const { run, pending, error } = useAction();
  const [adding, setAdding] = useState(false);

  return (
    <div className="max-w-3xl">
      <p className="mb-6">
        Customers type a code at checkout. A coupon’s terms can’t be changed once it’s made. Switch
        it off and make a new one instead.
      </p>
      <Button onClick={() => setAdding(true)}>Create a coupon</Button>
      {error && (
        <div className="mt-6">
          <ProblemNotice message={error} />
        </div>
      )}
      <div className="mt-8">
        <Filters>
          <SearchField hint="Code" {...table} />
          <FilterSelect
            label="Show"
            options={{ true: 'On', false: 'Off' }}
            value={table.filters.isActive}
            onChange={(value) => table.setFilter('isActive', value)}
          />
        </Filters>
      </div>
      <div className="mt-6">
        <QueryView query={query} loadingLabel="Loading coupons">
          {({ items, total }) =>
            items.length === 0 ? (
              <p>{table.isNarrowed ? 'No coupons match.' : 'No coupons yet.'}</p>
            ) : (
              <>
                <ul className="divide-y divide-border border-y border-border">
                  {items.map((coupon) => (
                    <li key={coupon.id} className="flex items-start justify-between gap-6 py-4">
                      <div className="min-w-0">
                        <p className="text-lg font-bold break-all">{coupon.code}</p>
                        <p>{describeDiscount(coupon)}</p>
                        <p className="text-muted-foreground">{describeDates(coupon)}</p>
                        <p className="text-muted-foreground">{describeUse(coupon)}</p>
                      </div>
                      <Switch
                        checked={coupon.isActive}
                        label={`Accept ${coupon.code}`}
                        text={coupon.isActive ? 'On' : 'Off'}
                        disabled={pending}
                        onChange={(isActive) =>
                          run(async () => {
                            await client.switchCoupon(coupon.id, isActive);
                            await invalidate('admin-coupons');
                          })
                        }
                      />
                    </li>
                  ))}
                </ul>
                <Pager
                  total={total}
                  page={table.page}
                  pageSize={PAGE_SIZE}
                  noun="coupon"
                  onPage={table.setPage}
                />
              </>
            )
          }
        </QueryView>
      </div>
      {adding && (
        <Dialog title="Create a coupon" onClose={() => setAdding(false)}>
          {(close) => <CouponForm onDone={close} />}
        </Dialog>
      )}
    </div>
  );
}

function describeDiscount({ kind, value, maxDiscountPaise, minSubtotalPaise }: Coupon): string {
  const discount = kind === 'percent' ? `${value}% off` : `${formatPaise(value)} off`;
  const limit = maxDiscountPaise === null ? '' : `, up to ${formatPaise(maxDiscountPaise)}`;
  const minimum = minSubtotalPaise
    ? `, on food worth ${formatPaise(minSubtotalPaise)} or more`
    : '';
  return discount + limit + minimum;
}

const describeDates = ({ startsAt, endsAt }: Coupon) =>
  `From ${formatDate(startsAt)}${endsAt ? ` until ${formatDate(endsAt)}` : ''}`;

function describeUse({ usedCount, totalLimit, perCustomerLimit }: Coupon): string {
  const used = `Used by ${usedCount}${totalLimit === null ? '' : ` of ${totalLimit}`} ${(totalLimit ?? usedCount) === 1 ? 'order' : 'orders'}`;
  const each =
    perCustomerLimit === null
      ? 'any number for each customer'
      : `${perCustomerLimit} for each customer`;
  return `${used}, ${each}`;
}

/** Dates are typed as Indian time, whatever the computer is set to. */
const toIso = (local: string): string | null => {
  const date = new Date(`${local}:00+05:30`);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
};
const INDIA_OFFSET_MS = 5.5 * 60 * 60_000;
const nowInIndia = () => new Date(Date.now() + INDIA_OFFSET_MS).toISOString().slice(0, 16);

/** Empty means no limit. Anything else has to be an amount. */
const optionalRupees = (text: string) => (text.trim() ? (parseRupees(text) ?? NaN) : null);

function CouponForm({ onDone }: { onDone: () => void }) {
  const { client } = useApi();
  const invalidate = useInvalidate();
  const form = useForm({
    schema: createCouponSchema,
    initial: {
      code: '',
      kind: 'percent' as CouponKind,
      value: '',
      maxDiscountPaise: '',
      minSubtotalPaise: '',
      startsAt: nowInIndia(),
      endsAt: '',
      totalLimit: '',
      perCustomerLimit: '1',
    },
    prepare: (values) => {
      const isPercent = values.kind === 'percent';
      return {
        code: values.code,
        kind: values.kind,
        value: isPercent ? toNumber(values.value) : parseRupees(values.value),
        maxDiscountPaise: isPercent ? optionalRupees(values.maxDiscountPaise) : null,
        minSubtotalPaise: optionalRupees(values.minSubtotalPaise) ?? 0,
        startsAt: toIso(values.startsAt),
        endsAt: values.endsAt ? toIso(values.endsAt) : null,
        totalLimit: toNumber(values.totalLimit),
        perCustomerLimit: toNumber(values.perCustomerLimit),
      };
    },
    errorFields: { COUPON_EXISTS: 'code' },
    onSubmit: async (input) => {
      await client.createCoupon(input);
      await invalidate('admin-coupons');
      onDone();
    },
  });
  const isPercent = form.values.kind === 'percent';

  return (
    <form {...form.formProps} className="mt-5 space-y-5">
      {form.formError && <ProblemNotice message={form.formError} />}
      <TextField
        label="Code"
        hint="3 to 20 letters and numbers"
        autoComplete="off"
        autoCapitalize="characters"
        maxLength={20}
        {...form.field('code')}
      />
      <div className="grid items-start gap-5 sm:grid-cols-2">
        <SelectField label="Kind" {...form.field('kind')}>
          <option value="percent">Percentage</option>
          <option value="amount">Fixed amount</option>
        </SelectField>
        <TextField
          label="Discount"
          inputMode="decimal"
          prefix={isPercent ? undefined : '₹'}
          action={isPercent && <span className="pr-3.5 text-muted-foreground">%</span>}
          {...form.field('value')}
        />
        {isPercent && (
          <TextField
            label="Largest discount"
            hint="Leave empty for no limit"
            prefix="₹"
            inputMode="decimal"
            {...form.field('maxDiscountPaise')}
          />
        )}
        <TextField
          label="Smallest order"
          hint="Food only. Leave empty for any"
          prefix="₹"
          inputMode="decimal"
          {...form.field('minSubtotalPaise')}
        />
      </div>
      <div className="grid items-start gap-5 sm:grid-cols-2">
        <TextField label="Starts" type="datetime-local" {...form.field('startsAt')} />
        <TextField
          label="Ends"
          type="datetime-local"
          hint="Indian time. Leave empty for no end"
          {...form.field('endsAt')}
        />
        <TextField
          label="Uses in total"
          hint="Leave empty for no limit"
          inputMode="numeric"
          {...form.field('totalLimit')}
        />
        <TextField
          label="Uses for each customer"
          hint="Leave empty for no limit"
          inputMode="numeric"
          {...form.field('perCustomerLimit')}
        />
      </div>
      <div className="flex items-center gap-6">
        <Button type="submit" disabled={form.pending}>
          {form.pending ? 'Creating' : 'Create coupon'}
        </Button>
        <Button variant="link" onClick={onDone} disabled={form.pending}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
