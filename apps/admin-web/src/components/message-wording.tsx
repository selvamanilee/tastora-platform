'use client';

import { useNotificationTemplates } from '@tastora/api-client/admin';
import { useApi, useInvalidate } from '@tastora/api-client/react';
import { fillWording, notificationTemplateInputSchema, unknownField } from '@tastora/schemas';
import {
  type Channel,
  CHANNELS,
  NOTIFICATION_KINDS,
  type NotificationTemplate,
} from '@tastora/types';
import {
  Button,
  Dialog,
  ProblemNotice,
  QueryView,
  Section,
  TextArea,
  TextField,
  useForm,
} from '@tastora/ui';
import { useState } from 'react';
import { CHANNEL_LABEL, KIND_LABEL } from './message-labels';

const AUDIENCES = [
  ['customer', 'To customers'],
  ['partner', 'To restaurants'],
  ['delivery', 'To delivery partners'],
  ['anyone', 'To anyone who asked support'],
] as const;

const EXAMPLE = {
  restaurant: 'Annapoorna',
  branch: 'RS Puram',
  order: 'TS-1042',
  pay: '₹35',
  count: '3',
  subject: 'Something was missing',
};
/** What each word in braces stands for. */
const FIELD_LABEL: Record<keyof typeof EXAMPLE, string> = {
  restaurant: 'the restaurant’s name',
  branch: 'the branch',
  order: 'the order’s number',
  pay: 'what they earn',
  count: 'how many orders they missed',
  subject: 'what the question was about',
};

export function MessageWording() {
  const [changing, setChanging] = useState<NotificationTemplate>();
  return (
    <>
      <p className="max-w-2xl">
        Each message always appears in the app. It also goes out in the other ways named here, if
        the person allows it.
      </p>
      <QueryView query={useNotificationTemplates()} loadingLabel="Loading the wording">
        {(templates) => (
          <>
            {AUDIENCES.map(([audience, title]) => (
              <Section key={audience} title={title}>
                <ul className="max-w-3xl divide-y divide-border border-y border-border">
                  {templates
                    .filter(({ kind }) => NOTIFICATION_KINDS[kind].audience === audience)
                    .map((template) => (
                      <Row
                        key={template.kind}
                        template={template}
                        onChange={() => setChanging(template)}
                      />
                    ))}
                </ul>
              </Section>
            ))}
          </>
        )}
      </QueryView>
      {changing && (
        <Dialog title={KIND_LABEL[changing.kind]} onClose={() => setChanging(undefined)}>
          {(close) => <WordingForm template={changing} onDone={close} />}
        </Dialog>
      )}
    </>
  );
}

function Row({
  template: { kind, title, message, channels },
  onChange,
}: {
  template: NotificationTemplate;
  onChange: () => void;
}) {
  return (
    <li className="flex flex-wrap items-start justify-between gap-x-8 gap-y-1 py-4">
      <div className="min-w-0 flex-1 basis-72">
        <h3 className="font-bold">{KIND_LABEL[kind]}</h3>
        <p>
          <strong className="font-semibold">{title}.</strong> {message}
        </p>
        <p className="text-muted-foreground">
          {channels.length
            ? `Also by ${channels.map((c) => CHANNEL_LABEL[c].toLowerCase()).join(', ')}`
            : 'Only in the app'}
        </p>
      </div>
      <Button
        variant="link"
        aria-label={`Change the wording for “${KIND_LABEL[kind]}”`}
        onClick={onChange}
      >
        Change
      </Button>
    </li>
  );
}

function WordingForm({ template, onDone }: { template: NotificationTemplate; onDone: () => void }) {
  const { client } = useApi();
  const invalidate = useInvalidate();
  const { kind } = template;
  const fields: readonly (keyof typeof EXAMPLE)[] = NOTIFICATION_KINDS[kind].fields;
  const [channels, setChannels] = useState<Channel[]>(template.channels);
  const form = useForm({
    schema: notificationTemplateInputSchema.superRefine((input, ctx) => {
      for (const name of ['title', 'message'] as const) {
        if (unknownField(kind, input[name]) === undefined) continue;
        const known = fields.map((field) => `{${field}}`).join(' and ');
        ctx.addIssue({
          code: 'custom',
          path: [name],
          message: `Only ${known} can stand in braces here.`,
        });
      }
    }),
    initial: { title: template.title, message: template.message },
    prepare: (values) => ({ ...values, channels }),
    onSubmit: async (input) => {
      await client.changeNotificationTemplate(kind, input);
      await invalidate('admin-messages');
      onDone();
    },
  });
  const { title, message } = form.values;
  return (
    <form {...form.formProps} className="mt-5 space-y-5">
      {form.formError && <ProblemNotice message={form.formError} />}
      <TextField label="Title" maxLength={60} {...form.field('title')} />
      <TextArea
        label="Message"
        hint={fields.map((field) => `{${field}} becomes ${FIELD_LABEL[field]}.`).join(' ')}
        {...form.field('message')}
      />
      <p>
        <span className="block font-semibold">How it reads</span>
        {fillWording(title, EXAMPLE)}. {fillWording(message, EXAMPLE)}
      </p>
      <fieldset>
        <legend className="font-semibold">Also send it by</legend>
        <div className="flex flex-wrap gap-x-6">
          {CHANNELS.map((channel) => (
            <label key={channel} className="flex min-h-11 cursor-pointer items-center gap-3">
              <input
                type="checkbox"
                className="size-5 accent-leaf"
                checked={channels.includes(channel)}
                onChange={(event) =>
                  setChannels(
                    CHANNELS.filter((c) =>
                      c === channel ? event.target.checked : channels.includes(c),
                    ),
                  )
                }
              />
              {CHANNEL_LABEL[channel]}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="flex items-center gap-6">
        <Button type="submit" disabled={form.pending}>
          {form.pending ? 'Saving' : 'Save wording'}
        </Button>
        <Button variant="link" onClick={onDone} disabled={form.pending}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
