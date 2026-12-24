import type { RiderLocation } from './delivery';

/** Socket.IO events sent by the API. Order events join this map in Phase 10. */
export interface ServerToClientEvents {
  'system.ready': (payload: { serverTime: string }) => void;
  /** To those following the order, between collecting and handing over. */
  'delivery.location': (payload: { orderId: string; location: RiderLocation }) => void;
}

/** How long the API sends an order's location after `order.track`. Ask again before it ends. */
export const TRACKING_LASTS_MS = 5 * 60_000;

export interface ClientToServerEvents {
  /** Follows one of your own orders. The token is an access token from the REST API. */
  'order.track': (
    request: { orderId: string; accessToken: string },
    answer: (result: { ok: boolean }) => void,
  ) => void;
}
