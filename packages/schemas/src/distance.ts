import type { GeoPoint } from '@tastora/types';

export const EARTH_DIAMETER_METERS = 12_742_000;

const radians = (degrees: number) => (degrees * Math.PI) / 180;

/** In a straight line, by the same formula that the API uses in SQL. */
export function metersBetween(a: GeoPoint, b: GeoPoint): number {
  const h =
    Math.sin(radians(b.latitude - a.latitude) / 2) ** 2 +
    Math.cos(radians(a.latitude)) *
      Math.cos(radians(b.latitude)) *
      Math.sin(radians(b.longitude - a.longitude) / 2) ** 2;
  return EARTH_DIAMETER_METERS * Math.asin(Math.sqrt(Math.min(1, h)));
}

/** 940 is “940 m”, and 1234 is “1.2 km”. */
export const formatMeters = (meters: number): string =>
  meters < 950
    ? `${Math.max(1, Math.round(meters / 10)) * 10} m`
    : `${(meters / 1000).toFixed(1).replace('.0', '')} km`;
