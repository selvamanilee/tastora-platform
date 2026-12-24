'use client';

import { useQueryClient } from '@tanstack/react-query';
import {
  type ClientToServerEvents,
  LISTENING_LASTS_MS,
  LIVE_EVENTS,
  type LiveEvent,
  type LiveEventName,
  type ServerToClientEvents,
} from '@tastora/types';
import {
  createContext,
  type ReactNode,
  use,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { io, type Socket } from 'socket.io-client';
import { useAuth } from './auth';
import type { ApiClient } from './client';

export type LiveConnectionState = 'connecting' | 'connected' | 'disconnected';
type LiveSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

interface LiveValue {
  socket: LiveSocket;
  state: LiveConnectionState;
  /** Whether events for the signed-in person arrive. If not, lists have to look for themselves. */
  isListening: boolean;
  /** Keeps the connection open for someone who is not signed in. Returns how to let go. */
  hold: () => () => void;
}

const LiveContext = createContext<LiveValue | null>(null);

export function useLive(): LiveValue {
  const value = use(LiveContext);
  if (!value) throw new Error('Wrap the app in <ApiProvider>.');
  return value;
}

const ANSWER_WITHIN_MS = 10_000;
/** Well before listening ends, so that one lost request does no harm. */
export const LISTEN_AGAIN_MS = LISTENING_LASTS_MS / 5;
const REMEMBERED = 200;

/** Everything on screen that other people change. */
const LIVE_QUERIES = [
  'order',
  'orders',
  'tracking',
  'restaurant-orders',
  'delivery-job',
  'delivery-profile',
  'deliveries',
  'earnings',
  'notifications',
  'tickets',
] as const;
const NEWS_QUERIES = ['notifications', 'tickets'] as const;

/**
 * One connection for the whole app. An event only says that something changed, so the answer to it
 * is to ask the API again. The same happens on every new connection: that is how a page catches up
 * after it was away.
 */
export function LiveProvider({
  baseUrl,
  client,
  isForPeople,
  children,
}: {
  baseUrl: string;
  client: ApiClient;
  /** The admin app watches the platform, not a person's own orders. */
  isForPeople: boolean;
  children: ReactNode;
}) {
  const queryClient = useQueryClient();
  const auth = useAuth();
  const userId = isForPeople && auth.status === 'signed-in' ? auth.user.id : undefined;
  const [socket] = useState<LiveSocket>(() =>
    // WebSocket first. The fallback needs a proxy that sends a browser to the same server each time.
    io(baseUrl, {
      autoConnect: false,
      transports: ['websocket', 'polling'],
      tryAllTransports: true,
    }),
  );
  const [state, setState] = useState<LiveConnectionState>('connecting');
  /** Who the server sends events for. */
  const [listener, setListener] = useState<string>();
  const [holders, setHolders] = useState(0);
  const isWanted = userId !== undefined || holders > 0;

  useEffect(() => {
    const onReady = () => setState('connected');
    const onLost = () => {
      setState('disconnected');
      setListener(undefined);
    };
    socket.on('system.ready', onReady);
    socket.on('disconnect', onLost);
    socket.on('connect_error', onLost);
    return () => {
      socket.off('system.ready', onReady);
      socket.off('disconnect', onLost);
      socket.off('connect_error', onLost);
    };
  }, [socket]);

  useEffect(() => {
    if (!isWanted) return;
    socket.connect();
    return () => {
      socket.disconnect();
    };
  }, [isWanted, socket]);

  useEffect(() => {
    if (!userId) return;
    let isOver = false;
    const ask = async (): Promise<boolean> => {
      const accessToken = client.getAccessToken();
      if (!accessToken) return false;
      const { ok } = await socket
        .timeout(ANSWER_WITHIN_MS)
        .emitWithAck('live.start', { accessToken });
      return ok;
    };
    const listen = async (): Promise<boolean> => {
      if (!socket.connected) return false;
      try {
        if (await ask()) return true;
        // The access token has run out.
        await client.restoreSession();
        return await ask();
      } catch {
        // The connection broke, or there is no session any more. Whatever follows starts again.
        return false;
      }
    };
    const start = async () => {
      const ok = await listen();
      if (isOver || !ok) return;
      setListener(userId);
      for (const key of LIVE_QUERIES) void queryClient.invalidateQueries({ queryKey: [key] });
    };
    const keep = async () => {
      const ok = await listen();
      if (!isOver) setListener(ok ? userId : undefined);
    };

    const seen: string[] = [];
    const onEvent = (name: LiveEventName, { id, orderId }: LiveEvent) => {
      if (seen.includes(id)) return;
      seen.push(id);
      if (seen.length > REMEMBERED) seen.shift();
      const keys = name === 'notification.created' ? NEWS_QUERIES : LIVE_QUERIES;
      for (const key of keys) {
        const isAboutOne = key === 'order' || key === 'tracking';
        const queryKey = isAboutOne && orderId ? [key, orderId] : [key];
        void queryClient.invalidateQueries({ queryKey });
      }
    };
    const handlers = LIVE_EVENTS.map(
      (name) => [name, (event: LiveEvent) => onEvent(name, event)] as const,
    );
    for (const [name, handler] of handlers) socket.on(name, handler);
    socket.on('connect', start);
    if (socket.connected) void start();
    const timer = setInterval(() => void keep(), LISTEN_AGAIN_MS);
    return () => {
      isOver = true;
      clearInterval(timer);
      socket.off('connect', start);
      for (const [name, handler] of handlers) socket.off(name, handler);
    };
  }, [client, queryClient, socket, userId]);

  const hold = useCallback(() => {
    setHolders((count) => count + 1);
    return () => setHolders((count) => count - 1);
  }, []);
  const isListening = listener !== undefined && listener === userId;
  const value = useMemo(
    () => ({ socket, state, isListening, hold }),
    [socket, state, isListening, hold],
  );

  return <LiveContext value={value}>{children}</LiveContext>;
}

/** Whether the live connection works, for pages that say so. Keeps it open meanwhile. */
export function useLiveConnection(): LiveConnectionState {
  const { state, hold } = useLive();
  useEffect(() => hold(), [hold]);
  return state;
}

/** How long to wait before asking again: longer while events say when to. */
export function useRefresh(ms: number, whileListeningMs = 60_000): number {
  return useLive().isListening ? whileListeningMs : ms;
}
