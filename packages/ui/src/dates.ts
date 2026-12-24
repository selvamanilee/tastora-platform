const dateTime = new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Asia/Kolkata',
});
/** “24 Dec 2026, 7:30 pm”, in India. */
export const formatDateTime = (iso: string): string => dateTime.format(new Date(iso));

const day = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'UTC' });
/** `2026-12-24` as “24 Dec 2026”. */
export const formatDay = (isoDay: string): string => day.format(new Date(isoDay));

const DAY_MS = 24 * 60 * 60_000;
const INDIA_OFFSET_MS = 5.5 * 60 * 60_000;
/** The day in India, some days before today. */
export const daysAgo = (days: number): string =>
  new Date(Date.now() + INDIA_OFFSET_MS - days * DAY_MS).toISOString().slice(0, 10);
