import type { OpeningInterval } from '@tastora/types';

const DAY = 24 * 60;
const WEEK = 7 * DAY;
const INDIA_OFFSET_MS = 5.5 * 60 * 60 * 1000;

/** An interval as minutes since Sunday midnight. The end may run past the end of the week. */
function toWeekMinutes({ day, opensAt, closesAt }: OpeningInterval) {
  const start = day * DAY + opensAt;
  return { start, end: day * DAY + closesAt + (closesAt <= opensAt ? DAY : 0) };
}

/** True when any two intervals cover the same minute, including across midnight and the week's end. */
export function hoursOverlap(hours: OpeningInterval[]): boolean {
  const intervals = hours.map(toWeekMinutes).sort((a, b) => a.start - b.start);
  return intervals.some((current, i) => {
    const next = intervals[i + 1] ?? { start: (intervals[0]?.start ?? 0) + WEEK };
    return current.end > next.start;
  });
}

/** Whether a branch is open at a moment. A holiday cancels everything that starts on that date. */
export function isOpenAt(hours: OpeningInterval[], holidays: string[], at: Date): boolean {
  // India has one time zone and no daylight saving, so shifting the clock is exact.
  const local = new Date(at.getTime() + INDIA_OFFSET_MS);
  const minute = local.getUTCHours() * 60 + local.getUTCMinutes();
  const isHoliday = (daysAgo: number) =>
    holidays.includes(
      new Date(local.getTime() - daysAgo * DAY * 60_000).toISOString().slice(0, 10),
    );
  const today = local.getUTCDay();
  const yesterday = (today + 6) % 7;

  return hours.some(({ day, opensAt, closesAt }) => {
    const overnight = closesAt <= opensAt;
    if (day === today && !isHoliday(0) && minute >= opensAt && (overnight || minute < closesAt)) {
      return true;
    }
    return overnight && day === yesterday && !isHoliday(1) && minute < closesAt;
  });
}
