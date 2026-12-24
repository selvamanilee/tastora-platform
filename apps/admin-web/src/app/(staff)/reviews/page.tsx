import { PageTitle, RequireAuth } from '@tastora/ui';
import type { Metadata } from 'next';
import { ReviewTable } from '@/components/review-table';

export const metadata: Metadata = { title: 'Reviews' };

export default function ReviewsPage() {
  return (
    <RequireAuth permission="reviews:moderate">
      <PageTitle>Reviews</PageTitle>
      <ReviewTable />
    </RequireAuth>
  );
}
