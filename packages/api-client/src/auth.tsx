'use client';

import { useQueryClient } from '@tanstack/react-query';
import type { CurrentUser } from '@tastora/types';
import {
  createContext,
  type ReactNode,
  use,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { type ApiClient, ApiError } from './client';

type AuthState =
  | { status: 'loading' }
  | { status: 'signed-out' }
  | { status: 'signed-in'; user: CurrentUser }
  /** The session could not be checked, for example while offline. */
  | { status: 'unknown'; message: string };

type AuthValue = AuthState & {
  /** Records the user returned by a sign-in or profile request. */
  setUser: (user: CurrentUser) => void;
  signOut: () => Promise<void>;
  /** Checks the session again after `unknown`. */
  retry: () => void;
};

/**
 * Only a hint, holding no secret. It spares visitors a request that would fail, and tells other
 * tabs about signing in and out.
 */
const HINT_KEY = 'tastora.signed-in';

const AuthContext = createContext<AuthValue | null>(null);

export function useAuth(): AuthValue {
  const value = use(AuthContext);
  if (!value) throw new Error('Wrap the app in <ApiProvider>.');
  return value;
}

export function AuthProvider({ client, children }: { client: ApiClient; children: ReactNode }) {
  const queryClient = useQueryClient();
  const [state, setState] = useState<AuthState>({ status: 'loading' });

  const forget = useCallback(() => {
    writeHint(false);
    // Nothing one person loaded may be shown to the next.
    queryClient.clear();
    setState({ status: 'signed-out' });
  }, [queryClient]);

  const restore = useCallback(async () => {
    if (!readHint()) {
      setState({ status: 'signed-out' });
      return;
    }
    try {
      setState({ status: 'signed-in', user: await client.restoreSession() });
    } catch (error) {
      // A 401 has already gone through the session-ended handler.
      if (error instanceof ApiError && error.status === 401) return;
      const message = error instanceof ApiError ? error.message : 'Something went wrong.';
      setState({ status: 'unknown', message });
    }
  }, [client]);

  useEffect(() => {
    client.setSessionEndedHandler(forget);
    // The hint is in browser storage, which does not exist while the page is rendered on the server.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void restore();

    const onStorage = (event: StorageEvent) => {
      if (event.key !== HINT_KEY) return;
      if (event.newValue === null) forget();
      else void restore();
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [client, forget, restore]);

  const value = useMemo<AuthValue>(
    () => ({
      ...state,
      setUser: (user) => {
        writeHint(true);
        setState({ status: 'signed-in', user });
      },
      signOut: async () => {
        await client.logout();
        forget();
      },
      retry: () => {
        setState({ status: 'loading' });
        void restore();
      },
    }),
    [state, client, forget, restore],
  );

  return <AuthContext value={value}>{children}</AuthContext>;
}

// Storage throws when a browser blocks it. Sign-in then lasts until the page is reloaded.
function readHint(): boolean {
  try {
    return localStorage.getItem(HINT_KEY) !== null;
  } catch {
    return false;
  }
}

function writeHint(signedIn: boolean): void {
  try {
    if (signedIn) localStorage.setItem(HINT_KEY, '1');
    else localStorage.removeItem(HINT_KEY);
  } catch {
    // See above.
  }
}
