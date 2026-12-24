import { STAFF_PERMISSIONS } from '@tastora/types';
import { RequireAuth } from '@tastora/ui';
import { Overview } from '@/components/overview';

export default function OverviewPage() {
  return (
    <RequireAuth permission={STAFF_PERMISSIONS}>
      <Overview />
    </RequireAuth>
  );
}
