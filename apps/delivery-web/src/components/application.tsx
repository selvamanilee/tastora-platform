'use client';

import {
  useAction,
  useApi,
  useAuth,
  useDeliveryProfile,
  useInvalidate,
} from '@tastora/api-client/react';
import {
  type DeliveryDocumentType,
  type DeliveryPartnerStatus,
  type DocumentStatus,
  type OwnDeliveryPartner,
  requiredDocuments,
} from '@tastora/types';
import {
  ActionError,
  Button,
  ButtonLink,
  FileButton,
  PageTitle,
  QueryView,
  Section,
  StatusTag,
  type StatusTone,
} from '@tastora/ui';
import { ChangeVehicle, VEHICLE } from './vehicle-form';

const STATUS: Record<DeliveryPartnerStatus, { tone: StatusTone; label: string; message: string }> =
  {
    draft: {
      tone: 'neutral',
      label: 'Not sent yet',
      message: 'Finish everything below, then send your application.',
    },
    in_review: {
      tone: 'waiting',
      label: 'In review',
      message: 'We’re checking your documents. You can go online as soon as we approve them.',
    },
    approved: { tone: 'good', label: 'Approved', message: 'You can go online and take orders.' },
    rejected: {
      tone: 'bad',
      label: 'Changes needed',
      message: 'Fix what’s listed here, then send it again.',
    },
    suspended: {
      tone: 'bad',
      label: 'Suspended',
      message: 'You can’t take orders. Contact support to sort this out.',
    },
  };
const DOCUMENTS: Record<DeliveryDocumentType, { name: string; detail: string }> = {
  photo_id: { name: 'Photo ID', detail: 'Your voter ID, passport or masked Aadhaar.' },
  driving_licence: { name: 'Driving licence', detail: 'Both sides, in one file.' },
  vehicle_registration: {
    name: 'Vehicle registration',
    detail: 'The certificate for the plate above.',
  },
};
const DOCUMENT_STATUS: Record<DocumentStatus, { tone: StatusTone; label: string }> = {
  pending: { tone: 'neutral', label: 'Uploaded' },
  verified: { tone: 'good', label: 'Verified' },
  rejected: { tone: 'bad', label: 'Replace this' },
};

export function ApplicationPage() {
  return (
    <QueryView query={useDeliveryProfile()} loadingLabel="Loading your application">
      {(partner) => <Application partner={partner} />}
    </QueryView>
  );
}

function Application({ partner }: { partner: OwnDeliveryPartner }) {
  const { tone, label, message } = STATUS[partner.status];
  const isEditable = partner.status === 'draft' || partner.status === 'rejected';
  const isDecided = partner.status === 'approved' || partner.status === 'suspended';
  return (
    <>
      <PageTitle>{isDecided ? 'Your details' : 'Your application'}</PageTitle>
      <StatusTag tone={tone}>{label}</StatusTag>
      <p className="mt-3 max-w-xl text-lg">{message}</p>
      {partner.statusReason && (
        <p className="mt-3 max-w-xl border-l-4 border-destructive pl-4 whitespace-pre-line">
          {partner.statusReason}
        </p>
      )}
      <Section title="Vehicle">
        {isEditable ? (
          <ChangeVehicle vehicle={partner.vehicle} vehicleNumber={partner.vehicleNumber} />
        ) : (
          <p>{[VEHICLE[partner.vehicle], partner.vehicleNumber].filter(Boolean).join(' ')}</p>
        )}
      </Section>
      <Section
        title="Documents"
        hint={
          isEditable
            ? 'Only our review team can open these. PDF, JPEG or PNG, up to 10 MB.'
            : 'These can’t change once they’re sent. Contact support if one has expired.'
        }
      >
        <ul className="divide-y divide-border border-y border-border">
          {requiredDocuments(partner.vehicle).map((type) => (
            <DocumentRow key={type} type={type} partner={partner} isEditable={isEditable} />
          ))}
        </ul>
      </Section>
      {isEditable && <SendApplication partner={partner} />}
    </>
  );
}

function DocumentRow({
  type,
  partner,
  isEditable,
}: {
  type: DeliveryDocumentType;
  partner: OwnDeliveryPartner;
  isEditable: boolean;
}) {
  const { client } = useApi();
  const invalidate = useInvalidate();
  const { run, pending, error } = useAction();
  const document = partner.documents.find((d) => d.type === type);
  const status = document && DOCUMENT_STATUS[document.status];
  const { name, detail } = DOCUMENTS[type];
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 py-3">
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-x-3 font-semibold">
          {name}
          {status && <StatusTag tone={status.tone}>{status.label}</StatusTag>}
        </p>
        <p className="break-words text-muted-foreground">{document?.fileName ?? detail}</p>
        {document?.note && <p className="font-medium text-destructive">{document.note}</p>}
        <ActionError message={error} />
      </div>
      {isEditable && (
        <FileButton
          kind="document"
          label={name}
          variant="link"
          disabled={pending}
          aria-label={`${document ? 'Replace' : 'Upload'} ${name}`}
          onFile={(file) =>
            run(async () => {
              await client.setDeliveryDocument(type, file);
              await invalidate('delivery-profile');
            })
          }
        >
          {pending ? 'Uploading' : document ? 'Replace' : 'Upload'}
        </FileButton>
      )}
    </li>
  );
}

function SendApplication({ partner }: { partner: OwnDeliveryPartner }) {
  const auth = useAuth();
  const { client } = useApi();
  const invalidate = useInvalidate();
  const { run, pending, error } = useAction();
  const user = auth.status === 'signed-in' ? auth.user : null;
  const hasContact = !!user?.phone && !!user.name;
  const left = partner.missing.length;
  return (
    <Section title="Send it to us">
      {!hasContact ? (
        <>
          <p className="max-w-xl">
            Add your name and mobile number to your account first. Restaurants and customers need
            them to reach you.
          </p>
          <ButtonLink href="/account" variant="outline" className="mt-4">
            Go to your account
          </ButtonLink>
        </>
      ) : left > 0 ? (
        <p>{left === 1 ? 'One document is' : `${left} documents are`} still missing above.</p>
      ) : (
        <>
          <p className="mb-4 max-w-xl">
            Check your vehicle and documents first. They can’t change after you send them.
          </p>
          <Button
            disabled={pending}
            onClick={() =>
              run(async () => {
                await client.submitDeliveryProfile();
                await invalidate('delivery-profile');
              })
            }
          >
            {pending ? 'Sending' : 'Send application'}
          </Button>
          <ActionError message={error} />
        </>
      )}
    </Section>
  );
}
