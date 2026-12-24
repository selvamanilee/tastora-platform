'use client';

import { useApi } from '@tastora/api-client/react';
import { createContext, type ReactNode, use, useEffect, useState } from 'react';

const EVERY_MS = 10_000;
const FIND_WITHIN_MS = 9_000;

type LocationState = 'off' | 'finding' | 'sharing' | 'blocked' | 'unavailable';
const LocationContext = createContext<LocationState>('off');
export const useLocationState = () => use(LocationContext);

/** Reports where this phone is for as long as Tastora needs it, on every page of the portal. */
export function LocationProvider({
  isWanted,
  children,
}: {
  isWanted: boolean;
  children: ReactNode;
}) {
  const { client } = useApi();
  const [state, setState] = useState<LocationState>('finding');

  useEffect(() => {
    if (!isWanted) return;
    let isOver = false;
    const report = () => {
      navigator.geolocation.getCurrentPosition(
        async ({ coords: { latitude, longitude } }) => {
          if (isOver) return;
          try {
            await client.sendLocation({ latitude, longitude });
            if (!isOver) setState('sharing');
          } catch {
            // The next one follows in seconds, and the page itself says when the connection is lost.
          }
        },
        ({ code, PERMISSION_DENIED }) => {
          if (!isOver) setState(code === PERMISSION_DENIED ? 'blocked' : 'unavailable');
        },
        { enableHighAccuracy: true, maximumAge: EVERY_MS / 2, timeout: FIND_WITHIN_MS },
      );
    };
    report();
    const timer = setInterval(report, EVERY_MS);
    return () => {
      isOver = true;
      clearInterval(timer);
      setState('finding');
    };
  }, [client, isWanted]);
  useScreenOn(isWanted);

  return <LocationContext value={isWanted ? state : 'off'}>{children}</LocationContext>;
}

/** A phone that locks its screen stops telling web pages where it is. */
function useScreenOn(isWanted: boolean): void {
  useEffect(() => {
    if (!isWanted || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | undefined;
    let isOver = false;
    const keep = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        lock = await navigator.wakeLock.request('screen');
        if (isOver) await lock.release();
      } catch {
        // Refused when the battery is low. Everything else still works.
      }
    };
    void keep();
    // Browsers let go of it whenever the page is hidden.
    document.addEventListener('visibilitychange', keep);
    return () => {
      isOver = true;
      document.removeEventListener('visibilitychange', keep);
      void lock?.release();
    };
  }, [isWanted]);
}
