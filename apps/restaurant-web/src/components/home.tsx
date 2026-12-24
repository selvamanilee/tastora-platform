'use client';

import { useAuth } from '@tastora/api-client/react';
import { PortalPage } from '@tastora/ui';
import { Overview } from './overview';
import { PortalShell } from './portal-shell';
import { RegisterRestaurant } from './register-restaurant';

/** The public front page for visitors, and the owner's overview once signed in. */
export function Home() {
  const auth = useAuth();
  if (auth.status !== 'signed-in') {
    return (
      <PortalPage
        product="Partner"
        tone="leaf"
        headline="Your kitchen, open to the whole city."
        description="Register your restaurant, add your branches and menu, and send it to us for approval. Then take orders and run your kitchen from here."
      />
    );
  }
  return (
    <PortalShell>
      {auth.user.permissions.includes('restaurant:manage') ? <Overview /> : <RegisterRestaurant />}
    </PortalShell>
  );
}
