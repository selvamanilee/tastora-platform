import type { Place } from '@tastora/types';

export const DAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const;

/** Straight-line distances from a rounded location, so no more exact than 100 m. */
export function formatDistance(meters: number): string {
  if (meters < 950) return `${Math.max(1, Math.round(meters / 100)) * 100} m away`;
  return `${(meters / 1000).toFixed(1).replace('.0', '')} km away`;
}

/** 540 → “9 am”, 1350 → “10:30 pm”. */
export function formatMinutes(minutes: number): string {
  const hour = Math.floor(minutes / 60) % 24;
  const rest = minutes % 60;
  const clock = `${hour % 12 || 12}${rest ? `:${String(rest).padStart(2, '0')}` : ''}`;
  return `${clock} ${hour < 12 ? 'am' : 'pm'}`;
}

/** Leaves out what repeats, such as a town that names its district. */
export const describePlace = ({ name, district, state }: Place): string =>
  [...new Set([name, district, state])].filter(Boolean).slice(1).join(', ');

const dateTime = new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Asia/Kolkata',
});
export const formatDateTime = (iso: string): string => dateTime.format(new Date(iso));

const time = new Intl.DateTimeFormat('en-IN', { timeStyle: 'short', timeZone: 'Asia/Kolkata' });
export const formatTime = (iso: string): string => time.format(new Date(iso));
