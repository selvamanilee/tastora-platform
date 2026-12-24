'use client';

import { useAction } from '@tastora/api-client/react';
import type { ReasonInput, ReviewDocumentInput } from '@tastora/schemas';
import type { DocumentStatus, RestaurantStatus } from '@tastora/types';
import { ActionError, Button, StatusTag, type StatusTone } from '@tastora/ui';
import { type ReactNode, useState } from 'react';
import { formatDate } from './format';
import { ReasonDialog } from './reason-dialog';

/** What restaurants and delivery partners have in common while staff check them. */
interface CheckedDocument {
  fileName: string;
  status: DocumentStatus;
  note: string | null;
  uploadedAt: string;
}

const DOCUMENT_STATUS: Record<DocumentStatus, { tone: StatusTone; label: string }> = {
  pending: { tone: 'waiting', label: 'Not checked' },
  verified: { tone: 'good', label: 'Verified' },
  rejected: { tone: 'bad', label: 'Rejected' },
};

export function ReviewSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-10 border-t border-border pt-6">
      <h2 className="mb-4 text-2xl font-bold">{title}</h2>
      {children}
    </section>
  );
}

export function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="font-semibold break-words">{children}</dd>
    </div>
  );
}

/** The buttons that move a restaurant or a partner to the next status. */
export function Decision({
  noun,
  name,
  subject: { status, documents },
  suspendHint,
  actions,
}: {
  noun: 'restaurant' | 'partner';
  name: string;
  subject: { status: RestaurantStatus; documents: CheckedDocument[] };
  suspendHint: string;
  actions: {
    approve: () => Promise<void>;
    reject: (input: ReasonInput) => Promise<void>;
    suspend: (input: ReasonInput) => Promise<void>;
    reinstate: () => Promise<void>;
  };
}) {
  const { run, pending, error } = useAction();
  const [explaining, setExplaining] = useState(false);
  const stop = () => setExplaining(false);

  if (status === 'in_review') {
    const unchecked = documents.some((d) => d.status !== 'verified');
    return (
      <div className="mt-6">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <Button disabled={pending || unchecked} onClick={() => run(actions.approve)}>
            {pending ? 'Approving' : `Approve ${noun}`}
          </Button>
          <Button variant="outline" onClick={() => setExplaining(true)}>
            Send back
          </Button>
        </div>
        {unchecked && <p className="mt-3">Verify every document to approve this {noun}.</p>}
        <ActionError message={error} />
        {explaining && (
          <ReasonDialog
            title={`Send ${name} back`}
            hint={`The ${noun === 'restaurant' ? 'owner' : noun} sees this. Say what to fix.`}
            submitLabel="Send back"
            onSubmit={(reason) => actions.reject({ reason })}
            onClose={stop}
          />
        )}
      </div>
    );
  }
  if (status === 'approved') {
    return (
      <div className="mt-6">
        <Button variant="outline" onClick={() => setExplaining(true)}>
          Suspend {noun}
        </Button>
        {explaining && (
          <ReasonDialog
            title={`Suspend ${name}`}
            hint={suspendHint}
            submitLabel={`Suspend ${noun}`}
            onSubmit={(reason) => actions.suspend({ reason })}
            onClose={stop}
          />
        )}
      </div>
    );
  }
  if (status === 'suspended') {
    return (
      <div className="mt-6">
        <Button disabled={pending} onClick={() => run(actions.reinstate)}>
          {pending ? 'Reinstating' : `Reinstate ${noun}`}
        </Button>
        <ActionError message={error} />
      </div>
    );
  }
  return null;
}

export function DocumentRow({
  name,
  document,
  canOpen,
  isInReview,
  open,
  review,
}: {
  name: string;
  document: CheckedDocument;
  canOpen: boolean;
  isInReview: boolean;
  open: () => Promise<{ url: string }>;
  review: (input: ReviewDocumentInput) => Promise<void>;
}) {
  const { run, pending, error } = useAction();
  const [explaining, setExplaining] = useState(false);
  const { tone, label } = DOCUMENT_STATUS[document.status];

  const download = () =>
    run(async () => {
      const { url } = await open();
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
      {canOpen && (
        <div className="flex flex-wrap gap-x-6">
          <Button
            variant="link"
            disabled={pending}
            aria-label={`Download ${name}`}
            onClick={download}
          >
            Download
          </Button>
          {isInReview && document.status !== 'verified' && (
            <Button
              variant="link"
              disabled={pending}
              aria-label={`Verify ${name}`}
              onClick={() => run(() => review({ status: 'verified' }))}
            >
              Verify
            </Button>
          )}
          {isInReview && document.status !== 'rejected' && (
            <Button
              variant="link"
              disabled={pending}
              aria-label={`Reject ${name}`}
              onClick={() => setExplaining(true)}
            >
              Reject
            </Button>
          )}
        </div>
      )}
      {explaining && (
        <ReasonDialog
          title={`Reject the ${name}`}
          hint="This appears beside the document once you send everything back."
          submitLabel="Reject document"
          onSubmit={(note) => review({ status: 'rejected', note })}
          onClose={() => setExplaining(false)}
        />
      )}
    </li>
  );
}
