import { formatPaise } from '@tastora/schemas';
import type { CouponKind } from '@tastora/types';

export interface CouponTerms {
  kind: CouponKind;
  value: number;
  maxDiscountPaise: number | null;
  minSubtotalPaise: number;
  startsAt: Date;
  endsAt: Date | null;
  totalLimit: number | null;
  perCustomerLimit: number | null;
  isActive: boolean;
}

export interface CouponUse {
  total: number;
  byCustomer: number;
}

export const UNKNOWN_COUPON = 'This code isn’t valid.';

/** Why the coupon cannot be used now, or null when it can. */
export function couponProblem(
  coupon: CouponTerms,
  { now, subtotalPaise, used }: { now: Date; subtotalPaise: number; used: CouponUse },
): string | null {
  // Codes that are off or not out yet look like codes that never existed.
  if (!coupon.isActive || now < coupon.startsAt) return UNKNOWN_COUPON;
  if (coupon.endsAt && now >= coupon.endsAt) return 'This coupon has ended.';
  if (coupon.perCustomerLimit !== null && used.byCustomer >= coupon.perCustomerLimit) {
    return coupon.perCustomerLimit === 1
      ? 'You’ve already used this coupon.'
      : `You’ve already used this coupon ${coupon.perCustomerLimit} times.`;
  }
  if (coupon.totalLimit !== null && used.total >= coupon.totalLimit) {
    return 'This coupon has been used up.';
  }
  if (subtotalPaise < coupon.minSubtotalPaise) {
    const missing = formatPaise(coupon.minSubtotalPaise - subtotalPaise);
    return `Add food worth ${missing} more to use this coupon.`;
  }
  return null;
}

/** Fractions of a paisa are dropped. */
export function couponDiscount(
  { kind, value, maxDiscountPaise }: CouponTerms,
  subtotalPaise: number,
): number {
  const discount = kind === 'percent' ? Math.floor((subtotalPaise * value) / 100) : value;
  return Math.min(discount, maxDiscountPaise ?? Infinity, subtotalPaise);
}
