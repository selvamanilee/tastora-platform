import type { ReactNode } from 'react';
import { PortalShell, RequireRestaurant } from '@/components/portal-shell';

/** Every page in this group works on the signed-in owner's restaurant. */
export default function PortalLayout({ children }: { children: ReactNode }) {
  return (
    <PortalShell>
      <RequireRestaurant>{children}</RequireRestaurant>
    </PortalShell>
  );
}
