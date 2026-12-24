import type { Bill, Charges } from '@tastora/types';
import { couponDiscount, couponProblem, type CouponTerms, UNKNOWN_COUPON } from './coupon-rules';
import { priceOrder } from './pricing';

const CHARGES: Charges = {
  deliveryBasePaise: 3000,
  deliveryIncludedMeters: 3000,
  deliveryPerKmPaise: 800,
  platformFeePaise: 500,
  foodTaxBasisPoints: 500,
  serviceTaxBasisPoints: 1800,
};
const NO_CHARGES: Charges = {
  deliveryBasePaise: 0,
  deliveryIncludedMeters: 0,
  deliveryPerKmPaise: 0,
  platformFeePaise: 0,
  foodTaxBasisPoints: 0,
  serviceTaxBasisPoints: 0,
};

const price = (order: Partial<Parameters<typeof priceOrder>[0]> = {}): Bill =>
  priceOrder({
    subtotalPaise: 40_000,
    discountPaise: 0,
    packagingFeePaise: 2000,
    distanceMeters: 1000,
    charges: CHARGES,
    ...order,
  });

describe('priceOrder', () => {
  it('adds up every part of the bill', () => {
    expect(price({ discountPaise: 5000 })).toEqual({
      subtotalPaise: 40_000,
      discountPaise: 5000,
      packagingFeePaise: 2000,
      deliveryFeePaise: 3000,
      platformFeePaise: 500,
      // 5% of 35,000 + 2,000, and 18% of 3,000 + 500.
      foodTaxPaise: 1850,
      serviceTaxPaise: 630,
      totalPaise: 42_980,
    });
  });

  it.each([
    [0, 3000],
    [3000, 3000],
    [3001, 3800],
    [4000, 3800],
    [4001, 4600],
    [10_500, 3000 + 8 * 800],
  ])('at %i m, delivery costs %i paise', (distanceMeters, fee) => {
    expect(price({ distanceMeters }).deliveryFeePaise).toBe(fee);
  });

  it('never discounts more than the food costs', () => {
    const bill = price({ subtotalPaise: 9000, discountPaise: 50_000, packagingFeePaise: 0 });
    expect(bill).toMatchObject({ discountPaise: 9000, foodTaxPaise: 0 });
    expect(bill.totalPaise).toBe(3000 + 500 + 630);
  });

  it.each([
    [109, 5], // 5.45
    [110, 6], // 5.5
    [111, 6], // 5.55
  ])('rounds the tax on %i paise to %i', (subtotalPaise, foodTaxPaise) => {
    expect(price({ subtotalPaise, packagingFeePaise: 0 })).toMatchObject({ foodTaxPaise });
  });

  it('can be free', () => {
    const free = price({
      subtotalPaise: 100,
      discountPaise: 100,
      packagingFeePaise: 0,
      charges: NO_CHARGES,
    });
    expect(free.totalPaise).toBe(0);
  });

  it('always equals the sum of whole, non-negative parts', () => {
    for (let i = 0; i < 500; i++) {
      const bill = price({
        subtotalPaise: 100 + i * 7919,
        discountPaise: i * 3571,
        packagingFeePaise: i * 13,
        distanceMeters: i * 41,
      });
      const { totalPaise, subtotalPaise, discountPaise, ...added } = bill;
      const sum = Object.values(added).reduce((a, b) => a + b, subtotalPaise - discountPaise);
      expect(totalPaise).toBe(sum);
      expect(Object.values(bill).every((n) => Number.isInteger(n) && n >= 0)).toBe(true);
    }
  });
});

const NOW = new Date('2026-06-15T10:00:00Z');
const coupon = (terms: Partial<CouponTerms> = {}): CouponTerms => ({
  kind: 'percent',
  value: 20,
  maxDiscountPaise: null,
  minSubtotalPaise: 0,
  startsAt: new Date('2026-06-01T00:00:00Z'),
  endsAt: null,
  totalLimit: null,
  perCustomerLimit: null,
  isActive: true,
  ...terms,
});
const problem = (
  terms: Partial<CouponTerms>,
  { subtotalPaise = 40_000, total = 0, byCustomer = 0, now = NOW } = {},
) => couponProblem(coupon(terms), { now, subtotalPaise, used: { total, byCustomer } });

describe('couponDiscount', () => {
  it.each([
    [{ value: 20 }, 40_000, 8000],
    [{ value: 20, maxDiscountPaise: 5000 }, 40_000, 5000],
    [{ value: 33 }, 101, 33], // 33.33
    [{ value: 100 }, 12_345, 12_345],
    [{ kind: 'amount' as const, value: 10_000 }, 40_000, 10_000],
    [{ kind: 'amount' as const, value: 10_000 }, 6000, 6000],
  ])('%j on %i paise takes off %i', (terms, subtotal, expected) => {
    expect(couponDiscount(coupon(terms), subtotal)).toBe(expected);
  });
});

describe('couponProblem', () => {
  it('accepts a coupon within its terms', () => {
    expect(problem({ minSubtotalPaise: 40_000, totalLimit: 5, perCustomerLimit: 2 })).toBeNull();
    expect(
      problem(
        { minSubtotalPaise: 40_000, totalLimit: 5, perCustomerLimit: 2 },
        { total: 4, byCustomer: 1 },
      ),
    ).toBeNull();
  });

  it('starts and ends on time', () => {
    const edge = new Date('2026-06-15T10:00:00Z');
    expect(problem({ startsAt: edge })).toBeNull();
    expect(problem({ startsAt: new Date(edge.getTime() + 1) })).toBe(UNKNOWN_COUPON);
    expect(problem({ endsAt: new Date(edge.getTime() + 1) })).toBeNull();
    expect(problem({ endsAt: edge })).toBe('This coupon has ended.');
  });

  it('does not reveal a coupon that is switched off', () => {
    expect(problem({ isActive: false })).toBe(UNKNOWN_COUPON);
  });

  it('stops at its limits', () => {
    expect(problem({ totalLimit: 5 }, { total: 5 })).toBe('This coupon has been used up.');
    expect(problem({ perCustomerLimit: 1 }, { byCustomer: 1 })).toBe(
      'You’ve already used this coupon.',
    );
    expect(problem({ perCustomerLimit: 3 }, { byCustomer: 3 })).toContain('3 times');
  });

  it('says how much is missing', () => {
    expect(problem({ minSubtotalPaise: 50_000 }, { subtotalPaise: 40_050 })).toBe(
      'Add food worth ₹99.50 more to use this coupon.',
    );
  });
});
