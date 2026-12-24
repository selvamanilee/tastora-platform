/** Socket.IO events sent by the API. Order and delivery events join this map in later phases. */
export interface ServerToClientEvents {
  'system.ready': (payload: { serverTime: string }) => void;
}

/** Clients cannot send any events yet. */
export type ClientToServerEvents = Record<string, never>;
