'use client';

import type { AdminRestaurantListQuery, UserListQuery } from '@tastora/schemas';
import {
  keepPreviousData,
  QueryClient,
  QueryClientProvider,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import type { AppName, ServerToClientEvents } from '@tastora/types';
import { createContext, type ReactNode, use, useEffect, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import { AuthProvider } from './auth';
import { type ApiClient, ApiError, createApiClient } from './client';

const STATUS_REFRESH_MS = 15_000;

interface ApiContextValue {
  baseUrl: string;
  client: ApiClient;
}

const ApiContext = createContext<ApiContextValue | null>(null);

export function useApi(): ApiContextValue {
  const value = use(ApiContext);
  if (!value) throw new Error('Wrap the app in <ApiProvider>.');
  return value;
}

function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        // Retrying cannot fix a request the API has rejected.
        retry: (failures, error) =>
          failures < 2 && !(error instanceof ApiError && error.status && error.status < 500),
      },
    },
  });
}

export function ApiProvider({
  baseUrl,
  app,
  children,
}: {
  baseUrl: string;
  app: AppName;
  children: ReactNode;
}) {
  const [queryClient] = useState(createQueryClient);
  const [api] = useState(() => ({ baseUrl, client: createApiClient(baseUrl, app) }));
  return (
    <QueryClientProvider client={queryClient}>
      <ApiContext value={api}>
        <AuthProvider client={api.client}>{children}</AuthProvider>
      </ApiContext>
    </QueryClientProvider>
  );
}

export function useCuisines() {
  const { client } = useApi();
  return useQuery({
    queryKey: ['cuisines'],
    queryFn: ({ signal }) => client.listCuisines(signal),
  });
}

export function usePlatformStatus() {
  const { client } = useApi();
  return useQuery({
    queryKey: ['platform-status'],
    queryFn: ({ signal }) => client.getStatus(signal),
    refetchInterval: STATUS_REFRESH_MS,
    staleTime: 0,
  });
}

export function useSessions() {
  const { client } = useApi();
  return useQuery({
    queryKey: ['sessions'],
    queryFn: ({ signal }) => client.listSessions(signal),
  });
}

export function useUsers(query: UserListQuery) {
  const { client } = useApi();
  return useQuery({
    queryKey: ['users', query],
    queryFn: ({ signal }) => client.listUsers(query, signal),
    // Keeps the table in place while the next page or search loads.
    placeholderData: keepPreviousData,
  });
}

export function useRestaurant() {
  const { client } = useApi();
  return useQuery({
    queryKey: ['restaurant'],
    queryFn: ({ signal }) => client.getRestaurant(signal),
  });
}

export function useBranches() {
  const { client } = useApi();
  return useQuery({
    queryKey: ['branches'],
    queryFn: ({ signal }) => client.listBranches(signal),
  });
}

export function useMenu() {
  const { client } = useApi();
  return useQuery({ queryKey: ['menu'], queryFn: ({ signal }) => client.getMenu(signal) });
}

export function useAdminRestaurants(query: AdminRestaurantListQuery) {
  const { client } = useApi();
  return useQuery({
    queryKey: ['admin-restaurants', 'list', query],
    queryFn: ({ signal }) => client.listAdminRestaurants(query, signal),
    placeholderData: keepPreviousData,
  });
}

export function useAdminRestaurant(id: string) {
  const { client } = useApi();
  return useQuery({
    queryKey: ['admin-restaurants', 'one', id],
    queryFn: ({ signal }) => client.getAdminRestaurant(id, signal),
  });
}

export function useAdminCuisines() {
  const { client } = useApi();
  return useQuery({
    queryKey: ['admin-cuisines'],
    queryFn: ({ signal }) => client.listAdminCuisines(signal),
  });
}

type QueryKey =
  | 'admin-cuisines'
  | 'admin-restaurants'
  | 'branches'
  | 'menu'
  | 'restaurant'
  | 'sessions'
  | 'users';

/** Re-reads everything whose key starts with one of `keys`. */
export function useInvalidate() {
  const queryClient = useQueryClient();
  return (...keys: QueryKey[]) =>
    Promise.all(keys.map((key) => queryClient.invalidateQueries({ queryKey: [key] })));
}

/** One thing a button does: whether it is running, and why it failed last time. */
export function useAction() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();

  /** Resolves to whether it worked. */
  async function run(work: () => Promise<unknown>): Promise<boolean> {
    if (pending) return false;
    setPending(true);
    setError(undefined);
    try {
      await work();
      return true;
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : 'Something went wrong. Try again.');
      return false;
    } finally {
      setPending(false);
    }
  }

  return { run, pending, error };
}

export type LiveConnectionState = 'connecting' | 'connected' | 'disconnected';

/** Holds a Socket.IO connection open while the component is mounted. It reconnects by itself. */
export function useLiveConnection(): LiveConnectionState {
  const { baseUrl } = useApi();
  const [state, setState] = useState<LiveConnectionState>('connecting');

  useEffect(() => {
    const socket: Socket<ServerToClientEvents> = io(baseUrl);
    socket.on('system.ready', () => setState('connected'));
    socket.on('disconnect', () => setState('disconnected'));
    socket.on('connect_error', () => setState('disconnected'));
    return () => {
      socket.close();
    };
  }, [baseUrl]);

  return state;
}

export { useAuth } from './auth';
