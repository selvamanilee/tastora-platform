'use client';

import { useAdminDeliveryPartner, useApi, useAuth, useInvalidate } from '@tastora/api-client/react';
import { formatPaise } from '@tastora/schemas';
import type { AdminDeliveryPartner, DeliveryDocumentType } from '@tastora/types';
import { Button, QueryView, useCan } from '@tastora/ui';
import { useState } from 'react';
import { VEHICLE } from './delivery-partner-table';
import { formatDate } from './format';
import { RestaurantStatusTag } from './restaurant-status';
import { Decision, DocumentRow, Fact, ReviewSection } from './review-parts';
import { describeBalance, TransferDialog } from './transfer-dialog';

const DOCUMENTS: Record<DeliveryDocumentType, string> = {
  photo_id: 'Photo ID',
  driving_licence: 'Driving licence',
  vehicle_registration: 'Vehicle registration',
};

export function DeliveryPartnerReview({ id }: { id: string }) {
  return (
    <QueryView query={useAdminDeliveryPartner(id)} loadingLabel="Loading delivery partner">
      {(partner) => <Review partner={partner} />}
    </QueryView>
  );
}

function Review({ partner }: { partner: AdminDeliveryPartner }) {
  const auth = useAuth();
  const { client } = useApi();
  const invalidate = useInvalidate();
  const canReview =
    auth.status === 'signed-in' && auth.user.permissions.includes('delivery-partners:review');
  const canPay = useCan()('settlements:manage');
  const [paying, setPaying] = useState(false);
  const { id, person, earned, account } = partner;
  const name = person.name ?? 'No name yet';
  const refresh = () => invalidate('admin-delivery-partners');
  /** Does it to this partner, then shows what became of them. */
  const then =
    <T extends unknown[]>(act: (id: string, ...rest: T) => Promise<unknown>) =>
    async (...rest: T) => {
      await act(id, ...rest);
      await refresh();
    };

  return (
    <>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <h1 className="display-type text-4xl">{name}</h1>
        <RestaurantStatusTag status={partner.status} />
      </div>
      {partner.statusReason && (
        <p className="mt-4 max-w-2xl border-l-4 border-destructive pl-4 whitespace-pre-line">
          {partner.statusReason}
        </p>
      )}
      {canReview && (
        <Decision
          noun="partner"
          name={name}
          subject={partner}
          suspendHint="The partner sees this. They get no new orders, but can still hand over food they have collected."
          actions={{
            approve: then(client.approveDeliveryPartner),
            reject: then(client.rejectDeliveryPartner),
            suspend: then(client.suspendDeliveryPartner),
            reinstate: then(client.reinstateDeliveryPartner),
          }}
        />
      )}

      <ReviewSection title="Details">
        <dl className="grid max-w-3xl gap-x-10 gap-y-4 sm:grid-cols-2">
          <Fact label="Mobile number">{person.phone ?? 'Not added yet'}</Fact>
          <Fact label="Email">{person.email ?? 'Not added yet'}</Fact>
          <Fact label="Vehicle">
            {[VEHICLE[partner.vehicle], partner.vehicleNumber].filter(Boolean).join(' ')}
          </Fact>
          <Fact label="Sent for approval">
            {partner.submittedAt ? formatDate(partner.submittedAt) : 'Not yet'}
          </Fact>
          <Fact label="Right now">{partner.isOnline ? 'Online' : 'Offline'}</Fact>
          <Fact label="Deliveries">{earned.deliveries}</Fact>
          <Fact label="Earned so far">{formatPaise(earned.payPaise)}</Fact>
          <Fact label="Cash taken from customers">{formatPaise(earned.collectedPaise)}</Fact>
        </dl>
      </ReviewSection>

      <ReviewSection title="Money">
        <p className="text-lg font-bold">{describeBalance(account.balancePaise)}</p>
        {canPay && partner.submittedAt && (
          <Button variant="outline" className="mt-4" onClick={() => setPaying(true)}>
            Record a payment
          </Button>
        )}
        {account.transfers.length > 0 && (
          <ul
            aria-label="Payments"
            className="mt-5 max-w-3xl divide-y divide-border border-y border-border"
          >
            {account.transfers.map((transfer) => (
              <li key={transfer.id} className="flex justify-between gap-6 py-3">
                <span className="min-w-0 break-words">
                  {transfer.kind === 'paid_out' ? 'Paid to the partner' : 'Cash handed over'}
                  <span className="block text-muted-foreground">
                    {formatDate(transfer.createdAt)}, {transfer.reference}
                  </span>
                </span>
                <span className="font-bold tabular-nums">{formatPaise(transfer.amountPaise)}</span>
              </li>
            ))}
          </ul>
        )}
        {paying && (
          <TransferDialog
            partner={{ id, name, balancePaise: account.balancePaise }}
            onClose={() => setPaying(false)}
          />
        )}
      </ReviewSection>

      <ReviewSection title="Documents">
        {partner.documents.length === 0 ? (
          <p>None uploaded yet.</p>
        ) : (
          <ul className="max-w-3xl divide-y divide-border border-y border-border">
            {partner.documents.map((document) => (
              <DocumentRow
                key={document.id}
                name={DOCUMENTS[document.type]}
                document={document}
                canOpen={canReview}
                isInReview={partner.status === 'in_review'}
                open={() => client.openDeliveryDocument(id, document.id)}
                review={async (input) => {
                  await client.reviewDeliveryDocument(id, document.id, input);
                  await refresh();
                }}
              />
            ))}
          </ul>
        )}
      </ReviewSection>
    </>
  );
}
