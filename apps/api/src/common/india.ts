const INDIA_OFFSET_MS = 5.5 * 60 * 60_000;

/** `2026-12-24` in India. */
export const dayInIndia = (at: Date): string =>
  new Date(at.getTime() + INDIA_OFFSET_MS).toISOString().slice(0, 10);

/** The midnight in India that begins a day such as `2026-12-24`. */
export const startOfDay = (day: string): Date => new Date(`${day}T00:00:00+05:30`);
