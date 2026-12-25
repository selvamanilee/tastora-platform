'use client';

import { useAdminUser } from '@tastora/api-client/admin';
import { useAction, useApi, useAuth, useInvalidate } from '@tastora/api-client/react';
import { formatPaise } from '@tastora/schemas';
import type { AdminUser } from '@tastora/types';
import {
  ActionError,
  Button,
  ButtonLink,
  QueryView,
  ScrollTable,
  Section,
  StatusTag,
  useCan,
} from '@tastora/ui';
import { useState } from 'react';
import { formatDate } from './format';
import { ORDER_COLUMNS } from './order-table';
import { ReasonDialog } from './reason-dialog';
import { RestaurantStatusTag } from './restaurant-status';
import { Fact } from './review-parts';
import { ROLE_LABELS } from './role-labels';
import { RolesDialog } from './roles-dialog';

export function UserDetails({ id }: { id: string }) {
  return (
    <QueryView query={useAdminUser(id)} loadingLabel="Loading user">
      {(user) => <Details user={user} />}
    </QueryView>
  );
}

function Details({ user }: { user: AdminUser }) {
  const can = useCan();
  const { orders, restaurant, deliveryPartnerId } = user;
  const name = user.name ?? 'No name yet';
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <h1 className="display-type text-4xl">{name}</h1>
        {user.status === 'suspended' && <StatusTag tone="bad">Suspended</StatusTag>}
      </div>
      {user.statusReason && (
        <p className="mt-4 max-w-2xl border-l-4 border-destructive pl-4 whitespace-pre-line">
          {user.statusReason}
        </p>
      )}
      <Actions user={user} name={name} />
      <Section title="Details">
        <dl className="grid max-w-3xl gap-x-10 gap-y-4 sm:grid-cols-2">
          <Fact label="Mobile number">{user.phone ?? 'Not added yet'}</Fact>
          <Fact label="Email">{user.email ?? 'Not added yet'}</Fact>
          <Fact label="Roles">
            {user.roles.map((role) => ROLE_LABELS[role].name).join(', ') || 'None'}
          </Fact>
          <Fact label="Joined">{formatDate(user.createdAt)}</Fact>
          {restaurant && (
            <Fact label="Restaurant">
              {can('restaurants:read') ? (
                <ButtonLink
                  variant="link"
                  href={`/restaurants/${restaurant.id}`}
                  className="mr-3 min-h-0"
                >
                  {restaurant.name}
                </ButtonLink>
              ) : (
                <span className="mr-3">{restaurant.name}</span>
              )}
              <RestaurantStatusTag status={restaurant.status} />
            </Fact>
          )}
          {deliveryPartnerId && can('delivery-partners:read') && (
            <Fact label="Delivers for Tastora">
              <ButtonLink
                variant="link"
                href={`/delivery-partners/${deliveryPartnerId}`}
                className="min-h-0"
              >
                See their application
              </ButtonLink>
            </Fact>
          )}
          <Fact label="Questions waiting for an answer">{user.openTickets}</Fact>
        </dl>
      </Section>
      <Section title="Orders">
        <p>
          {orders.placed === 0
            ? 'Hasn’t ordered anything.'
            : `Placed ${orders.placed} and received ${orders.delivered}, for ${formatPaise(orders.spentPaise)} in total.`}
        </p>
        {can('orders:read') && orders.latest.length > 0 && (
          <ScrollTable label="Orders" className="mt-4">
            <table aria-label="Latest orders" className="w-full min-w-[56rem] text-left">
              <thead>
                <tr className="border-b-2 border-foreground">
                  {ORDER_COLUMNS.map(({ heading, isNumber }) => (
                    <th key={heading} className={`py-2 pr-6 ${isNumber ? 'text-right' : ''}`}>
                      {heading}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {orders.latest.map((order) => (
                  <tr key={order.id} className="border-b border-border align-top">
                    {ORDER_COLUMNS.map(({ heading, cell, isNumber }) => (
                      <td
                        key={heading}
                        className={`py-3 pr-6 ${isNumber ? 'text-right tabular-nums' : ''}`}
                      >
                        {cell(order)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollTable>
        )}
      </Section>
    </>
  );
}

function Actions({ user, name }: { user: AdminUser; name: string }) {
  const auth = useAuth();
  const can = useCan();
  const { client } = useApi();
  const invalidate = useInvalidate();
  const { run, pending, error } = useAction();
  const [open, setOpen] = useState<'roles' | 'suspend'>();
  const close = () => setOpen(undefined);
  if (auth.status !== 'signed-in') return null;
  if (user.id === auth.user.id) {
    return <p className="mt-4">This is you. Someone else has to change your roles.</p>;
  }
  const canRoles = can('users:manage-roles');
  // The API refuses it too: only an administrator can suspend other staff.
  const canSuspend = can('users:suspend');
  if (!canRoles && !canSuspend) return null;
  return (
    <div className="mt-6">
      <div className="flex flex-wrap gap-4">
        {canRoles && (
          <Button variant="outline" onClick={() => setOpen('roles')}>
            Change roles
          </Button>
        )}
        {canSuspend &&
          (user.status === 'active' ? (
            <Button variant="outline" onClick={() => setOpen('suspend')}>
              Suspend user
            </Button>
          ) : (
            <Button
              disabled={pending}
              onClick={() =>
                run(async () => {
                  await client.reinstateUser(user.id);
                  await invalidate('users');
                })
              }
            >
              {pending ? 'Reinstating' : 'Reinstate user'}
            </Button>
          ))}
      </div>
      <ActionError message={error} />
      {open === 'roles' && <RolesDialog user={user} onClose={close} />}
      {open === 'suspend' && (
        <ReasonDialog
          title={`Suspend ${name}?`}
          hint="For staff. They’re signed out everywhere and can’t sign in."
          submitLabel="Suspend user"
          onSubmit={async (reason) => {
            await client.suspendUser(user.id, { reason });
            await invalidate('users');
          }}
          onClose={close}
        />
      )}
    </div>
  );
}
