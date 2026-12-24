const date = new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Asia/Kolkata',
});

export const formatDate = (iso: string): string => date.format(new Date(iso));

/** Minutes after midnight as a 24-hour clock. The end of the day reads 00:00. */
export const formatMinutes = (minutes: number): string =>
  [Math.floor(minutes / 60) % 24, minutes % 60].map((n) => String(n).padStart(2, '0')).join(':');

/** Null when nothing was typed, and NaN when it is not a number. */
export const toNumber = (text: string): number | null => (text.trim() ? Number(text) : null);
