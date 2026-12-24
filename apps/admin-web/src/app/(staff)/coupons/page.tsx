import { RequireAuth } from '@tastora/ui';
import type { Metadata } from 'next';
import { CouponList } from '@/components/coupon-list';

export const metadata: Metadata = { title: 'Coupons' };

export default function CouponsPage() {
  return (
    <RequireAuth permission="coupons:manage">
      <h1 className="display-type mb-8 text-4xl">Coupons</h1>
      <CouponList />
    </RequireAuth>
  );
}
