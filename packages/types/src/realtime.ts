import type { RiderLocation } from './delivery';

/** Changes to an order, to everyone it concerns: its customer, restaurant and delivery partner. */
export const ORDER_EVENTS = [
  'order.created',
  'order.accepted',
  'order.preparing',
  'order.ready',
  'order.picked_up',
  'order.delivered',
  'order.undelivered',
  'order.rejected',
  'order.cancelled',
  'order.payment_failed',
  /** A partner is asked. Only that partner hears it. */
  'delivery.offered',
  'delivery.assigned',
  /** The partner who was asked or assigned is not any more. */
  'delivery.released',
] as const;
export const LIVE_EVENTS = [...ORDER_EVENTS, 'notification.created'] as const;
export type LiveEventName = (typeof LIVE_EVENTS)[number];

/**
 * Says that something changed, not what it became: read that from the REST API. So an event that
 * comes twice, late or not at all can do no harm.
 */
export interface LiveEvent {
  /** The same when an event is sent again. */
  id: string;
  orderId: string | null;
  at: string;
}

export type ServerToClientEvents = Record<LiveEventName, (event: LiveEvent) => void> & {
  'system.ready': (payload: { serverTime: string }) => void;
  /** To those following the order, between collecting and handing over. */
  'delivery.location': (payload: { orderId: string; location: RiderLocation }) => void;
};

/** How long `live.start` and `order.track` last. Ask again before they end. */
export const LISTENING_LASTS_MS = 5 * 60_000;

export interface ClientToServerEvents {
  /** Sends you the events that concern you, in the app that the access token belongs to. */
  'live.start': (
    request: { accessToken: string },
    answer: (result: { ok: boolean }) => void,
  ) => void;
  /** Follows the location of one of your own orders. */
  'order.track': (
    request: { orderId: string; accessToken: string },
    answer: (result: { ok: boolean }) => void,
  ) => void;
}
