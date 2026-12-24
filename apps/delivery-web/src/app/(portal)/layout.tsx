import type { ReactNode } from 'react';
import { PortalShell, RequirePartner } from '@/components/portal-shell';

export default function PortalLayout({ children }: { children: ReactNode }) {
  return (
    <PortalShell>
      <RequirePartner>{children}</RequirePartner>
    </PortalShell>
  );
}
