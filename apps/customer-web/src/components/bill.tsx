import { formatPaise } from '@tastora/schemas';
import type { Bill as BillAmounts } from '@tastora/types';

export function Bill({ bill, couponCode }: { bill: BillAmounts; couponCode: string | null }) {
  return (
    <dl className="space-y-1.5">
      <Row label="Food" paise={bill.subtotalPaise} />
      {bill.discountPaise > 0 && (
        <Row label={`Coupon ${couponCode ?? ''}`} paise={bill.discountPaise} isDiscount />
      )}
      {bill.packagingFeePaise > 0 && <Row label="Packaging" paise={bill.packagingFeePaise} />}
      <Row label="Delivery" paise={bill.deliveryFeePaise} />
      {bill.platformFeePaise > 0 && <Row label="Platform fee" paise={bill.platformFeePaise} />}
      {bill.foodTaxPaise > 0 && <Row label="Tax on food" paise={bill.foodTaxPaise} />}
      {bill.serviceTaxPaise > 0 && (
        <Row label="Tax on delivery and fees" paise={bill.serviceTaxPaise} />
      )}
      <div className="flex items-baseline justify-between gap-4 border-t-2 border-leaf-deep pt-3 text-xl font-bold">
        <dt>Total</dt>
        <dd className="tabular-nums">{formatPaise(bill.totalPaise)}</dd>
      </div>
    </dl>
  );
}

function Row({ label, paise, isDiscount }: { label: string; paise: number; isDiscount?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt>{label}</dt>
      <dd className="tabular-nums">
        {isDiscount ? `− ${formatPaise(paise)}` : paise === 0 ? 'Free' : formatPaise(paise)}
      </dd>
    </div>
  );
}
