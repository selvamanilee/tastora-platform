import type { GeoPoint } from '@tastora/types';

const FIND_TIMEOUT_MS = 15_000;
const REUSE_POSITION_MS = 5 * 60_000;

/**
 * Asks the device where it is. Rejects with something to tell the person, ending in `otherwise`:
 * what else they can do.
 */
export const findPosition = (otherwise: string, isExact = false) =>
  new Promise<GeoPoint>((resolve, reject) => {
    if (!('geolocation' in navigator)) {
      reject(new Error(`This browser can’t share your location. Instead, ${otherwise}.`));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve(coords),
      ({ code, PERMISSION_DENIED }) =>
        reject(
          new Error(
            code === PERMISSION_DENIED
              ? `Your browser isn’t sharing your location. Allow it, or ${otherwise} instead.`
              : `Your device couldn’t find your location. Instead, ${otherwise}.`,
          ),
        ),
      { enableHighAccuracy: isExact, timeout: FIND_TIMEOUT_MS, maximumAge: REUSE_POSITION_MS },
    );
  });
