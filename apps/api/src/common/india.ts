const INDIA_OFFSET_MS = 5.5 * 60 * 60_000;

/** `2026-12-24` in India. */
export const dayInIndia = (at: Date): string =>
  new Date(at.getTime() + INDIA_OFFSET_MS).toISOString().slice(0, 10);

/** The midnight in India that begins a day such as `2026-12-24`. */
export const startOfDay = (day: string): Date => new Date(`${day}T00:00:00+05:30`);

const DAY_MS = 24 * 60 * 60_000;
export const endOfDay = (day: string): Date => new Date(startOfDay(day).getTime() + DAY_MS);

/** A database filter for whole days in India. Either end can be open. */
export const inDays = ({ from, to }: { from?: string; to?: string }) => ({
  ...(from && { gte: startOfDay(from) }),
  ...(to && { lt: endOfDay(to) }),
});

export const daysBetween = (from: string, to: string): string[] => {
  const days: string[] = [];
  for (let at = Date.parse(from); at <= Date.parse(to); at += DAY_MS) {
    days.push(new Date(at).toISOString().slice(0, 10));
  }
  return days;
};
