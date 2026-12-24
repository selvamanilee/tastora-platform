'use client';

import { useAction, useApi, useInvalidate } from '@tastora/api-client/react';
import type { Branch } from '@tastora/types';
import { Switch } from '@tastora/ui';
import { ActionError } from './parts';

export function OrdersSwitch({ branch }: { branch: Branch }) {
  const { client } = useApi();
  const invalidate = useInvalidate();
  const { run, pending, error } = useAction();
  return (
    <div>
      <Switch
        checked={branch.isAcceptingOrders}
        label={`${branch.name} accepts orders`}
        text={branch.isAcceptingOrders ? 'Accepting orders' : 'Paused'}
        disabled={pending}
        onChange={(isAcceptingOrders) =>
          run(async () => {
            await client.updateBranch(branch.id, { isAcceptingOrders });
            await invalidate('branches');
          })
        }
      />
      <ActionError message={error} />
    </div>
  );
}
