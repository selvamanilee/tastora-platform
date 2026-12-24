import { PageTitle, RequireAuth } from '@tastora/ui';
import type { Metadata } from 'next';
import { AnalyticsReport } from '@/components/analytics';

export const metadata: Metadata = { title: 'Analytics' };

export default function AnalyticsPage() {
  return (
    <RequireAuth permission="reports:read">
      <PageTitle>Analytics</PageTitle>
      <AnalyticsReport />
    </RequireAuth>
  );
}
