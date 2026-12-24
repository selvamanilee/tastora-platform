import type { GeoPoint } from '@tastora/types';
import { EARTH_DIAMETER_METERS } from '../discovery/service-area';

const radians = (degrees: number) => (degrees * Math.PI) / 180;

/** In a straight line, by the same formula that decides which restaurants are listed. */
export function metersBetween(a: GeoPoint, b: GeoPoint): number {
  const h =
    Math.sin(radians(b.latitude - a.latitude) / 2) ** 2 +
    Math.cos(radians(a.latitude)) *
      Math.cos(radians(b.latitude)) *
      Math.sin(radians(b.longitude - a.longitude) / 2) ** 2;
  return EARTH_DIAMETER_METERS * Math.asin(Math.sqrt(Math.min(1, h)));
}
