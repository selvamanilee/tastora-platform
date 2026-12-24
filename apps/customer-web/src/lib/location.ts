'use client';

import type { GeoPoint } from '@tastora/types';
import { useMemo, useSyncExternalStore } from 'react';

/** Where the person wants food delivered. Kept only in their browser. */
export interface ChosenLocation extends GeoPoint {
  label: string;
}

const KEY = 'tastora.location';
const listeners = new Set<() => void>();
/** The saved text. Also holds the choice when the browser blocks storage. */
let saved: string | null | undefined;

function read(): string | null {
  if (saved === undefined) {
    try {
      saved = localStorage.getItem(KEY);
    } catch {
      saved = null;
    }
  }
  return saved;
}

function subscribe(listener: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key !== KEY) return;
    saved = event.newValue;
    listener();
  };
  listeners.add(listener);
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

function parse(text: string | null): ChosenLocation | null {
  try {
    const value = JSON.parse(text ?? 'null') as Partial<ChosenLocation> | null;
    const { latitude, longitude, label } = value ?? {};
    if (typeof latitude !== 'number' || typeof longitude !== 'number' || !label) return null;
    return { latitude, longitude, label };
  } catch {
    return null;
  }
}

/** Three decimals are about 100 m: enough to find restaurants, too little to find a front door. */
export const roughly = ({ latitude, longitude }: GeoPoint): GeoPoint => ({
  latitude: Number(latitude.toFixed(3)),
  longitude: Number(longitude.toFixed(3)),
});

export function chooseLocation(location: ChosenLocation): void {
  saved = JSON.stringify({ label: location.label, ...roughly(location) });
  try {
    localStorage.setItem(KEY, saved);
  } catch {
    // It then lasts until the page is reloaded.
  }
  listeners.forEach((listener) => listener());
}

/** `location` is undefined until the browser's storage has been read, and null when none is chosen. */
export function useChosenLocation() {
  const text = useSyncExternalStore(subscribe, read, () => undefined);
  return useMemo(() => {
    const location = text === undefined ? undefined : parse(text);
    // What API requests need. Empty when there is no location.
    const point: Partial<GeoPoint> = location
      ? { latitude: location.latitude, longitude: location.longitude }
      : {};
    return { location, point };
  }, [text]);
}
