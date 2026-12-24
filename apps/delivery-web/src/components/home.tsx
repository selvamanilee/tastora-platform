'use client';

import { useAuth, useDeliveryProfile } from '@tastora/api-client/react';
import { PortalPage, QueryView } from '@tastora/ui';
import { ApplicationPage } from './application';
import { PortalShell } from './portal-shell';
import { StartApplication } from './vehicle-form';
import { Work } from './work';

/** The public front page for visitors. Signed in: the application, and once approved, the work. */
export function Home() {
  const auth = useAuth();
  if (auth.status !== 'signed-in') {
    return (
      <PortalPage
        product="Delivery"
        tone="kokum"
        headline="Pick up. Drop&nbsp;off. Get&nbsp;paid."
        description="Send us your documents, go online when it suits you, and take orders near you. You see what a trip pays before you accept it."
      />
    );
  }
  return (
    <PortalShell>
      {auth.user.permissions.includes('delivery:work') ? <PartnerHome /> : <StartApplication />}
    </PortalShell>
  );
}

function PartnerHome() {
  return (
    <QueryView query={useDeliveryProfile()} loadingLabel="Loading your work">
      {(partner) =>
        partner.status === 'approved' || partner.status === 'suspended' ? (
          <Work partner={partner} />
        ) : (
          <ApplicationPage />
        )
      }
    </QueryView>
  );
}
