'use client';

import {
  useAction,
  useAdminRestaurant,
  useApi,
  useAuth,
  useInvalidate,
} from '@tastora/api-client/react';
import { formatPaise } from '@tastora/schemas';
import type {
  AdminRestaurant,
  Branch,
  DocumentStatus,
  DocumentType,
  RestaurantDocument,
} from '@tastora/types';
import { Button, FoodMark, Photo, QueryView, StatusTag, type StatusTone } from '@tastora/ui';
import { type ReactNode, useState } from 'react';
import { formatDate, formatMinutes } from './format';
import { ReasonDialog } from './reason-dialog';
import { RestaurantStatusTag } from './restaurant-status';

const DOCUMENTS: Record<DocumentType, string> = {
  fssai_license: 'FSSAI licence',
  pan_card: 'PAN card',
  gst_certificate: 'GST certificate',
};
const DOCUMENT_STATUS: Record<DocumentStatus, { tone: StatusTone; label: string }> = {
  pending: { tone: 'waiting', label: 'Not checked' },
  verified: { tone: 'good', label: 'Verified' },
  rejected: { tone: 'bad', label: 'Rejected' },
};
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function RestaurantReview({ id }: { id: string }) {
  const query = useAdminRestaurant(id);
  return (
    <QueryView query={query} loadingLabel="Loading restaurant">
      {(restaurant) => <Review restaurant={restaurant} />}
    </QueryView>
  );
}

function Review({ restaurant }: { restaurant: AdminRestaurant }) {
  const auth = useAuth();
  const canReview =
    auth.status === 'signed-in' && auth.user.permissions.includes('restaurants:review');
  const { owner, branches, menu } = restaurant;

  return (
    <>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <h1 className="display-type text-4xl">{restaurant.name}</h1>
        <RestaurantStatusTag status={restaurant.status} />
      </div>
      {restaurant.statusReason && (
        <p className="mt-4 max-w-2xl border-l-4 border-destructive pl-4 whitespace-pre-line">
          {restaurant.statusReason}
        </p>
      )}
      {canReview && <Decision restaurant={restaurant} />}

      <Section title="Details">
        <dl className="grid max-w-3xl gap-x-10 gap-y-4 sm:grid-cols-2">
          <Fact label="Owner">
            {[owner.name, owner.email, owner.phone].filter(Boolean).join(', ')}
          </Fact>
          <Fact label="Sent for approval">
            {restaurant.submittedAt ? formatDate(restaurant.submittedAt) : 'Not yet'}
          </Fact>
          <Fact label="FSSAI licence number">{restaurant.fssaiNumber}</Fact>
          <Fact label="GSTIN">{restaurant.gstin ?? 'Not registered'}</Fact>
          <Fact label="Cuisines">{restaurant.cuisines.map((c) => c.name).join(', ')}</Fact>
          <Fact label="Description">{restaurant.description || 'None'}</Fact>
        </dl>
        {restaurant.coverImageId && (
          <Photo
            id={restaurant.coverImageId}
            alt={`${restaurant.name} cover`}
            className="mt-6 aspect-video w-full max-w-sm"
          />
        )}
      </Section>

      <Section title="Documents">
        {restaurant.documents.length === 0 ? (
          <p>None uploaded yet.</p>
        ) : (
          <ul className="max-w-3xl divide-y divide-border border-y border-border">
            {restaurant.documents.map((document) => (
              <DocumentRow
                key={document.id}
                restaurant={restaurant}
                document={document}
                canReview={canReview}
              />
            ))}
          </ul>
        )}
      </Section>

      <Section title="Branches">
        {branches.length === 0 ? (
          <p>None added yet.</p>
        ) : (
          <ul className="max-w-3xl space-y-6">
            {branches.map((branch) => (
              <BranchSummary key={branch.id} branch={branch} />
            ))}
          </ul>
        )}
      </Section>

      <Section title="Menu">
        {menu.length === 0 ? (
          <p>Nothing added yet.</p>
        ) : (
          <div className="max-w-3xl space-y-6">
            {menu.map((category) => (
              <div key={category.id}>
                <h3 className="font-semibold">{category.name}</h3>
                <ul className="divide-y divide-border">
                  {category.items.map((item) => (
                    <li key={item.id} className="flex items-center gap-2.5 py-2">
                      <FoodMark type={item.foodType} />
                      <span className="flex-1">{item.name}</span>
                      <span>{formatPaise(item.pricePaise)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </Section>
    </>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-10 border-t border-border pt-6">
      <h2 className="mb-4 text-2xl font-bold">{title}</h2>
      {children}
    </section>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="font-semibold break-words">{children}</dd>
    </div>
  );
}

function ActionError({ message }: { message: string | undefined }) {
  return message ? (
    <p role="alert" className="mt-2 font-medium text-destructive">
      {message}
    </p>
  ) : null;
}

/** The buttons that move a restaurant to its next status. */
function Decision({ restaurant }: { restaurant: AdminRestaurant }) {
  const { client } = useApi();
  const invalidate = useInvalidate();
  const { run, pending, error } = useAction();
  const [explaining, setExplaining] = useState(false);
  const { id, name, status } = restaurant;
  const refresh = () => invalidate('admin-restaurants');

  if (status === 'in_review') {
    const unchecked = restaurant.documents.some((d) => d.status !== 'verified');
    return (
      <div className="mt-6">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <Button
            disabled={pending || unchecked}
            onClick={() =>
              run(async () => {
                await client.approveRestaurant(id);
                await refresh();
              })
            }
          >
            {pending ? 'Approving' : 'Approve restaurant'}
          </Button>
          <Button variant="outline" onClick={() => setExplaining(true)}>
            Send back
          </Button>
        </div>
        {unchecked && <p className="mt-3">Verify every document to approve this restaurant.</p>}
        <ActionError message={error} />
        {explaining && (
          <ReasonDialog
            title={`Send ${name} back`}
            hint="The owner sees this. Say what to fix."
            submitLabel="Send back"
            onSubmit={async (reason) => {
              await client.rejectRestaurant(id, { reason });
              await refresh();
            }}
            onClose={() => setExplaining(false)}
          />
        )}
      </div>
    );
  }
  if (status === 'approved') {
    return (
      <div className="mt-6">
        <Button variant="outline" onClick={() => setExplaining(true)}>
          Suspend restaurant
        </Button>
        {explaining && (
          <ReasonDialog
            title={`Suspend ${name}`}
            hint="The owner sees this. Customers stop seeing the restaurant at once."
            submitLabel="Suspend restaurant"
            onSubmit={async (reason) => {
              await client.suspendRestaurant(id, { reason });
              await refresh();
            }}
            onClose={() => setExplaining(false)}
          />
        )}
      </div>
    );
  }
  if (status === 'suspended') {
    return (
      <div className="mt-6">
        <Button
          disabled={pending}
          onClick={() =>
            run(async () => {
              await client.reinstateRestaurant(id);
              await refresh();
            })
          }
        >
          {pending ? 'Reinstating' : 'Reinstate restaurant'}
        </Button>
        <ActionError message={error} />
      </div>
    );
  }
  return null;
}

function DocumentRow({
  restaurant,
  document,
  canReview,
}: {
  restaurant: AdminRestaurant;
  document: RestaurantDocument;
  canReview: boolean;
}) {
  const { client } = useApi();
  const invalidate = useInvalidate();
  const { run, pending, error } = useAction();
  const [explaining, setExplaining] = useState(false);
  const name = DOCUMENTS[document.type];
  const { tone, label } = DOCUMENT_STATUS[document.status];

  const open = () =>
    run(async () => {
      const { url } = await client.openDocument(restaurant.id, document.id);
      // The file is sent as a download, so this page stays where it is.
      window.location.assign(url);
    });

  return (
    <li className="flex flex-wrap items-center justify-between gap-x-8 gap-y-1 py-3">
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-x-3 font-semibold">
          {name}
          <StatusTag tone={tone}>{label}</StatusTag>
        </p>
        <p className="break-words text-muted-foreground">
          {document.fileName}, uploaded {formatDate(document.uploadedAt)}
        </p>
        {document.note && <p className="font-medium text-destructive">{document.note}</p>}
        <ActionError message={error} />
      </div>
      {canReview && (
        <div className="flex flex-wrap gap-x-6">
          <Button variant="link" disabled={pending} aria-label={`Download ${name}`} onClick={open}>
            Download
          </Button>
          {restaurant.status === 'in_review' && (
            <>
              {document.status !== 'verified' && (
                <Button
                  variant="link"
                  disabled={pending}
                  aria-label={`Verify ${name}`}
                  onClick={() =>
                    run(async () => {
                      await client.reviewDocument(restaurant.id, document.id, {
                        status: 'verified',
                      });
                      await invalidate('admin-restaurants');
                    })
                  }
                >
                  Verify
                </Button>
              )}
              {document.status !== 'rejected' && (
                <Button
                  variant="link"
                  disabled={pending}
                  aria-label={`Reject ${name}`}
                  onClick={() => setExplaining(true)}
                >
                  Reject
                </Button>
              )}
            </>
          )}
        </div>
      )}
      {explaining && (
        <ReasonDialog
          title={`Reject the ${name}`}
          hint="The owner sees this beside the document once you send the restaurant back."
          submitLabel="Reject document"
          onSubmit={async (note) => {
            await client.reviewDocument(restaurant.id, document.id, { status: 'rejected', note });
            await invalidate('admin-restaurants');
          }}
          onClose={() => setExplaining(false)}
        />
      )}
    </li>
  );
}

function BranchSummary({ branch }: { branch: Branch }) {
  const { latitude, longitude } = branch;
  return (
    <li>
      <h3 className="font-semibold">{branch.name}</h3>
      <p>
        {branch.addressLine}, {branch.city}, {branch.state} {branch.pincode}
      </p>
      <p>
        {branch.phone}, delivers up to {branch.deliveryRadiusMeters / 1000} km.{' '}
        <a
          href={`https://www.openstreetmap.org/?mlat=${latitude}&mlon=${longitude}#map=17/${latitude}/${longitude}`}
          target="_blank"
          rel="noreferrer"
          className="font-semibold underline underline-offset-4"
        >
          Check the location on a map
        </a>
      </p>
      <p className="text-muted-foreground">
        {branch.hours.length === 0
          ? 'No opening hours'
          : branch.hours
              .map(
                (h) => `${DAYS[h.day]} ${formatMinutes(h.opensAt)} to ${formatMinutes(h.closesAt)}`,
              )
              .join(', ')}
      </p>
    </li>
  );
}
