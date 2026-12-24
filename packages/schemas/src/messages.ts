import {
  CHANNELS,
  type ContactSettings,
  MESSAGE_STATUSES,
  type MessagingHealth,
  NOTIFICATION_KIND_NAMES,
  NOTIFICATION_KINDS,
  type NotificationKind,
  type NotificationTemplate,
  type OutgoingMessage,
} from '@tastora/types';
import { z } from 'zod';
import { nullableText, pageFields, pageOf, searchField, text } from './fields';

const FIELD = /\{([^{}]*)\}/g;

/** Puts values in place of the words in braces. */
export const fillWording = (wording: string, values: Partial<Record<string, string>>): string =>
  wording.replace(FIELD, (_, name: string) => values[name] ?? '');

/** The first thing in braces that this kind of message has no value for. */
export function unknownField(kind: NotificationKind, wording: string): string | undefined {
  const known: readonly string[] = NOTIFICATION_KINDS[kind].fields;
  if (/[{}]/.test(wording.replace(FIELD, ''))) return '{';
  return [...wording.matchAll(FIELD)].map(([, name]) => name!).find((n) => !known.includes(n));
}

// --- Requests ---

export const contactSettingsInputSchema = z
  .strictObject({ email: z.boolean(), sms: z.boolean() })
  .partial();

/**
 * Tastora sends requests to these addresses, so only the push services of browsers are accepted.
 */
const PUSH_HOSTS =
  /^(fcm\.googleapis\.com|(.+\.)?push\.services\.mozilla\.com|(.+\.)?notify\.windows\.com|(.+\.)?push\.apple\.com)$/;
const isPushAddress = (value: string) => {
  if (!URL.canParse(value)) return false;
  const { protocol, hostname, port, username } = new URL(value);
  return protocol === 'https:' && !port && !username && PUSH_HOSTS.test(hostname);
};
const endpoint = z
  .string()
  .max(1000)
  .refine(isPushAddress, 'This browser’s push service isn’t supported.');
const base64Url = (length: number) => z.string().regex(new RegExp(`^[\\w-]{${length}}=*$`));

/** What `PushSubscription.toJSON()` gives. */
export const pushDeviceSchema = z.strictObject({
  endpoint,
  keys: z.strictObject({ p256dh: base64Url(87), auth: base64Url(22) }),
});
export const forgetPushDeviceSchema = z.strictObject({ endpoint: z.string().max(1000) });

export const messageListQuerySchema = z.strictObject({
  status: z.enum(MESSAGE_STATUSES).optional(),
  channel: z.enum(CHANNELS).optional(),
  search: searchField,
  ...pageFields,
});

const kind = z.enum(NOTIFICATION_KIND_NAMES);
export const notificationKindSchema = kind;
export const notificationTemplateInputSchema = z.strictObject({
  title: text(60, 'Enter a title.'),
  message: text(300, 'Enter a message.'),
  channels: z
    .array(z.enum(CHANNELS))
    .refine((list) => new Set(list).size === list.length, 'List each way once.'),
});

export type ContactSettingsInput = z.output<typeof contactSettingsInputSchema>;
export type PushDeviceInput = z.output<typeof pushDeviceSchema>;
export type ForgetPushDeviceInput = z.output<typeof forgetPushDeviceSchema>;
export type MessageListQuery = z.output<typeof messageListQuerySchema>;
export type NotificationTemplateInput = z.output<typeof notificationTemplateInputSchema>;

// --- Responses ---

export const contactSettingsSchema = z.object({
  email: z.object({ address: z.string(), isConfirmed: z.boolean(), isOn: z.boolean() }).nullable(),
  sms: z.object({ phone: z.string(), isOn: z.boolean() }).nullable(),
  available: z.array(z.enum(CHANNELS)),
  pushKey: nullableText,
}) satisfies z.ZodType<ContactSettings>;

export const outgoingMessageSchema = z.object({
  id: z.uuid(),
  kind: kind.nullable(),
  channel: z.enum(CHANNELS),
  status: z.enum(MESSAGE_STATUSES),
  message: z.string(),
  person: z.object({ id: z.uuid(), name: nullableText }),
  attempts: z.number(),
  problem: nullableText,
  createdAt: z.string(),
  finishedAt: nullableText,
}) satisfies z.ZodType<OutgoingMessage>;
export const outgoingMessagePageSchema = pageOf(outgoingMessageSchema);

export const messagingHealthSchema = z.object({
  channels: z.array(
    z.object({
      channel: z.enum(CHANNELS),
      isAvailable: z.boolean(),
      sent: z.number(),
      failed: z.number(),
      skipped: z.number(),
      waiting: z.number(),
    }),
  ),
  waitingSeconds: z.number().nullable(),
}) satisfies z.ZodType<MessagingHealth>;

export const notificationTemplateSchema = z.object({
  kind,
  title: z.string(),
  message: z.string(),
  channels: z.array(z.enum(CHANNELS)),
}) satisfies z.ZodType<NotificationTemplate>;
export const notificationTemplateListSchema = z.array(notificationTemplateSchema);
