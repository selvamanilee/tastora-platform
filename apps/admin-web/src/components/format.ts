export { formatDateTime as formatDate, formatDay } from '@tastora/ui';

/** Minutes after midnight as a 24-hour clock. The end of the day reads 00:00. */
export const formatMinutes = (minutes: number): string =>
  [Math.floor(minutes / 60) % 24, minutes % 60].map((n) => String(n).padStart(2, '0')).join(':');

/** Null when nothing was typed, and NaN when it is not a number. */
export const toNumber = (text: string): number | null => (text.trim() ? Number(text) : null);

/** 5.25 (%) is 525 basis points. More than two decimals stays a fraction, which is refused. */
export const toBasisPoints = (text: string): number | null => {
  const percent = toNumber(text);
  return percent === null ? null : Number((percent * 100).toFixed(4));
};
export const formatPercent = (basisPoints: number): string => `${basisPoints / 100}%`;
