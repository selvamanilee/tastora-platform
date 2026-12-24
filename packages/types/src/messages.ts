/** Ways a notification can leave Tastora. In the apps it always appears. */
export const CHANNELS = ['push', 'email', 'sms'] as const;
export type Channel = (typeof CHANNELS)[number];

/**
 * `sending` is a try under way. `failed` messages wait for staff: no more tries happen by
 * themselves. `skipped` ones were not needed any more, or had nowhere to go.
 */
export const MESSAGE_STATUSES = ['pending', 'sending', 'sent', 'failed', 'skipped'] as const;
export type MessageStatus = (typeof MESSAGE_STATUSES)[number];

const MINUTE = 60;

/** `lasts` is how many seconds a message is still worth sending. `fields` can fill its wording. */
interface Kind {
  audience: 'customer' | 'partner' | 'delivery' | 'anyone';
  fields: readonly string[];
  lasts: number;
}

export const NOTIFICATION_KINDS = {
  order_accepted: { audience: 'customer', fields: ['restaurant'], lasts: 30 * MINUTE },
  order_on_its_way: { audience: 'customer', fields: ['restaurant'], lasts: 15 * MINUTE },
  order_delivered: { audience: 'customer', fields: ['restaurant'], lasts: 180 * MINUTE },
  order_undelivered: { audience: 'customer', fields: ['restaurant'], lasts: 180 * MINUTE },
  order_unpaid: { audience: 'customer', fields: ['restaurant'], lasts: 180 * MINUTE },
  order_unanswered: { audience: 'customer', fields: ['restaurant'], lasts: 180 * MINUTE },
  order_turned_down: { audience: 'customer', fields: ['restaurant'], lasts: 180 * MINUTE },
  order_cancelled: { audience: 'customer', fields: ['restaurant'], lasts: 180 * MINUTE },
  order_cancelled_by_staff: { audience: 'customer', fields: ['restaurant'], lasts: 180 * MINUTE },
  kitchen_new_order: { audience: 'partner', fields: ['order', 'branch'], lasts: 8 * MINUTE },
  kitchen_cancelled: { audience: 'partner', fields: ['order'], lasts: 60 * MINUTE },
  kitchen_cancelled_by_staff: { audience: 'partner', fields: ['order'], lasts: 60 * MINUTE },
  kitchen_missed: { audience: 'partner', fields: ['order'], lasts: 180 * MINUTE },
  kitchen_undelivered: { audience: 'partner', fields: ['order'], lasts: 180 * MINUTE },
  delivery_offer: { audience: 'delivery', fields: ['restaurant', 'pay'], lasts: 40 },
  delivery_cancelled: { audience: 'delivery', fields: ['order'], lasts: 60 * MINUTE },
  delivery_reassigned: { audience: 'delivery', fields: ['order'], lasts: 60 * MINUTE },
  delivery_offline: { audience: 'delivery', fields: ['count'], lasts: 60 * MINUTE },
  support_answer: { audience: 'anyone', fields: ['subject'], lasts: 24 * 60 * MINUTE },
} as const satisfies Record<string, Kind>;

export type NotificationKind = keyof typeof NOTIFICATION_KINDS;
export const NOTIFICATION_KIND_NAMES = Object.keys(NOTIFICATION_KINDS) as NotificationKind[];
/** What has to be said for one kind, by the names in its wording. */
export type NotificationValues<K extends NotificationKind = NotificationKind> = Record<
  (typeof NOTIFICATION_KINDS)[K]['fields'][number],
  string
>;

/** The wording of one kind, and how it is sent. Administrators change both. */
export interface NotificationTemplate {
  kind: NotificationKind;
  title: string;
  /** Words in braces, such as `{restaurant}`, are filled in. */
  message: string;
  channels: Channel[];
}

/** How the signed-in person hears from Tastora outside the app. */
export interface ContactSettings {
  /** Null when they have none. */
  email: { address: string; isConfirmed: boolean; isOn: boolean } | null;
  sms: { phone: string; isOn: boolean } | null;
  /** The channels that Tastora can use now. */
  available: Channel[];
  /** For browsers to subscribe with. Null while push is not set up. */
  pushKey: string | null;
}

/** What a browser shows. Sent encrypted through its maker's push service. */
export interface PushPayload {
  title: string;
  body: string;
  /** A path in the app. */
  path: string;
  /** A newer message with the same tag replaces the older one. */
  tag: string;
}

export interface OutgoingMessage {
  id: string;
  kind: NotificationKind | null;
  channel: Channel;
  status: MessageStatus;
  message: string;
  person: { id: string; name: string | null };
  attempts: number;
  /** Why it was not sent. */
  problem: string | null;
  createdAt: string;
  finishedAt: string | null;
}

/** How sending goes: what was written in the last 24 hours, and what waits at this moment. */
export interface MessagingHealth {
  channels: ({ channel: Channel; isAvailable: boolean } & Record<
    'sent' | 'failed' | 'skipped' | 'waiting',
    number
  >)[];
  /** How long the oldest waiting message has waited. Null when none does. */
  waitingSeconds: number | null;
}
