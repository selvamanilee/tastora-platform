'use client';

import { useAction, useApi, useInvalidate, useRestaurant } from '@tastora/api-client/react';
import { updateRestaurantSchema } from '@tastora/schemas';
import {
  DOCUMENT_TYPES,
  type DocumentStatus,
  type DocumentType,
  type OwnRestaurant,
  REQUIRED_DOCUMENTS,
} from '@tastora/types';
import {
  Button,
  ProblemNotice,
  QueryView,
  StatusTag,
  type StatusTone,
  TextArea,
  TextField,
  useForm,
} from '@tastora/ui';
import { useState } from 'react';
import { CuisinePicker } from './cuisine-picker';
import { FileButton } from './file-button';
import { ActionError, PageTitle, Section } from './parts';
import { PictureSetting } from './picture-setting';

const DOCUMENTS: Record<DocumentType, string> = {
  fssai_license: 'FSSAI licence',
  pan_card: 'PAN card',
  gst_certificate: 'GST certificate',
};
const DOCUMENT_STATUS: Record<DocumentStatus, { tone: StatusTone; label: string }> = {
  pending: { tone: 'neutral', label: 'Uploaded' },
  verified: { tone: 'good', label: 'Verified' },
  rejected: { tone: 'bad', label: 'Replace this' },
};

export function RestaurantDetails() {
  const { client } = useApi();
  const invalidate = useInvalidate();
  const query = useRestaurant();
  return (
    <>
      <PageTitle>Restaurant details</PageTitle>
      <QueryView query={query} loadingLabel="Loading details">
        {(restaurant) => {
          const locked = restaurant.status !== 'draft' && restaurant.status !== 'rejected';
          return (
            <>
              <DetailsForm restaurant={restaurant} locked={locked} />
              <Section title="Cover picture" hint="Customers see this at the top of your page.">
                <PictureSetting
                  imageId={restaurant.coverImageId}
                  alt={restaurant.name}
                  onFile={async (file) => {
                    await client.setCover(file);
                    await invalidate('restaurant');
                  }}
                  onRemove={async () => {
                    await client.removeCover();
                    await invalidate('restaurant');
                  }}
                />
              </Section>
              <Section
                id="documents"
                title="Documents"
                hint={
                  locked
                    ? 'These can’t change once they’re sent for approval. Contact support if one has expired.'
                    : 'Only our review team can open these. PDF, JPEG or PNG, up to 10 MB.'
                }
              >
                <ul className="max-w-2xl divide-y divide-border border-y border-border">
                  {DOCUMENT_TYPES.map((type) => (
                    <DocumentRow key={type} type={type} restaurant={restaurant} locked={locked} />
                  ))}
                </ul>
              </Section>
            </>
          );
        }}
      </QueryView>
    </>
  );
}

function DetailsForm({ restaurant, locked }: { restaurant: OwnRestaurant; locked: boolean }) {
  const { client } = useApi();
  const invalidate = useInvalidate();
  const [saved, setSaved] = useState(false);
  const form = useForm({
    schema: updateRestaurantSchema,
    initial: {
      name: restaurant.name,
      description: restaurant.description,
      cuisineIds: restaurant.cuisines.map((c) => c.id),
      fssaiNumber: restaurant.fssaiNumber,
      gstin: restaurant.gstin ?? '',
    },
    onSubmit: async (input) => {
      setSaved(false);
      await client.updateRestaurant(input);
      await invalidate('restaurant');
      setSaved(true);
    },
  });
  const lockedHint = locked ? 'Contact support to change this.' : undefined;

  return (
    <form {...form.formProps} className="max-w-2xl space-y-6">
      {form.formError && <ProblemNotice message={form.formError} />}
      <TextField
        label="Restaurant name"
        readOnly={locked}
        hint={lockedHint}
        {...form.field('name')}
      />
      <TextArea
        label="Description (optional)"
        hint="What you cook, in a sentence or two. Customers see this."
        {...form.field('description')}
      />
      <CuisinePicker
        selected={form.values.cuisineIds}
        current={restaurant.cuisines}
        error={form.errorFor('cuisineIds')}
        onChange={(ids) => form.setValue('cuisineIds', ids)}
      />
      <TextField
        label="FSSAI licence number"
        inputMode="numeric"
        maxLength={14}
        readOnly={locked}
        hint={lockedHint ?? 'The 14 digits on your food safety licence. Customers see this.'}
        {...form.field('fssaiNumber')}
      />
      <TextField
        label="GSTIN (optional)"
        maxLength={15}
        autoCapitalize="characters"
        readOnly={locked}
        hint={lockedHint ?? 'Leave this empty if you aren’t registered for GST.'}
        {...form.field('gstin')}
      />
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <Button type="submit" disabled={form.pending}>
          {form.pending ? 'Saving' : 'Save details'}
        </Button>
        <span role="status">{saved && 'Details saved'}</span>
      </div>
    </form>
  );
}

function DocumentRow({
  type,
  restaurant,
  locked,
}: {
  type: DocumentType;
  restaurant: OwnRestaurant;
  locked: boolean;
}) {
  const { client } = useApi();
  const invalidate = useInvalidate();
  const { run, pending, error } = useAction();
  const document = restaurant.documents.find((d) => d.type === type);
  const status = document && DOCUMENT_STATUS[document.status];

  return (
    <li className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 py-3">
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-x-3 font-semibold">
          {DOCUMENTS[type]}
          {!REQUIRED_DOCUMENTS.includes(type) && ' (optional)'}
          {status && <StatusTag tone={status.tone}>{status.label}</StatusTag>}
        </p>
        <p className="break-words text-muted-foreground">
          {document?.fileName ?? 'Not uploaded yet'}
        </p>
        {document?.note && <p className="font-medium text-destructive">{document.note}</p>}
        <ActionError message={error} />
      </div>
      {!locked && (
        <FileButton
          kind="document"
          label={DOCUMENTS[type]}
          variant="link"
          disabled={pending}
          aria-label={`${document ? 'Replace' : 'Upload'} ${DOCUMENTS[type]}`}
          onFile={(file) =>
            run(async () => {
              await client.setDocument(type, file);
              await invalidate('restaurant');
            })
          }
        >
          {pending ? 'Uploading' : document ? 'Replace' : 'Upload'}
        </FileButton>
      )}
    </li>
  );
}
