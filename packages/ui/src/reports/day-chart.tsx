'use client';

import { type PointerEvent, useState } from 'react';
import { formatDay } from '../dates';
import { cn } from '../lib';

export interface DayValue {
  day: string;
  value: number;
}

/** More columns than this are too thin to tell apart, so they become weeks. */
const MAX_DAYS = 62;
const WEEK = 7;
const shortDay = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
});

interface Column {
  label: string;
  short: string;
  value: number;
}

export function toColumns(days: DayValue[]): Column[] {
  const size = days.length > MAX_DAYS ? WEEK : 1;
  const columns: Column[] = [];
  for (let start = 0; start < days.length; start += size) {
    const group = days.slice(start, start + size);
    const [first, last] = [group[0]!.day, group.at(-1)!.day];
    columns.push({
      label: first === last ? formatDay(first) : `${formatDay(first)} to ${formatDay(last)}`,
      short: shortDay.format(new Date(first)),
      value: group.reduce((sum, { value }) => sum + value, 0),
    });
  }
  return columns;
}

/** The end of the axis: 1, 2 or 5 with zeros, so that half of it is easy to read too. */
export function axisEnd(highest: number, smallest: number): number {
  if (highest <= smallest) return smallest;
  const unit = 10 ** Math.floor(Math.log10(highest));
  return [1, 2, 5, 10].map((step) => step * unit).find((end) => end >= highest)!;
}

/** One column for each day, or for each week when there are many days. */
export function DayChart({
  title,
  days,
  format,
  smallest,
}: {
  title: string;
  days: DayValue[];
  format: (value: number) => string;
  /** The axis reaches at least this far, so that one order does not look like a rush. */
  smallest: number;
}) {
  const [active, setActive] = useState<number>();
  const columns = toColumns(days);
  const end = axisEnd(Math.max(...columns.map(({ value }) => value)), smallest);
  const shown = active === undefined ? undefined : columns[active];
  const labelEvery = Math.ceil(columns.length / 4);

  const point = ({ currentTarget, clientX }: PointerEvent<HTMLDivElement>) => {
    const { left, width } = currentTarget.getBoundingClientRect();
    const index = Math.floor(((clientX - left) / width) * columns.length);
    setActive(Math.min(columns.length - 1, Math.max(0, index)));
  };

  return (
    <figure>
      <figcaption className="flex flex-wrap items-baseline justify-between gap-x-6">
        <span className="text-lg font-bold">{title}</span>
        <span aria-hidden className="min-h-6 text-muted-foreground">
          {shown && (
            <>
              {shown.label}{' '}
              <strong className="text-foreground tabular-nums">{format(shown.value)}</strong>
            </>
          )}
        </span>
      </figcaption>
      <div aria-hidden className="mt-3 flex gap-3">
        <div className="flex h-48 flex-col justify-between text-right text-muted-foreground tabular-nums">
          {[end, end / 2, 0].map((value) => (
            <span key={value} className="-my-3">
              {format(value)}
            </span>
          ))}
        </div>
        <div className="min-w-0 flex-1">
          <div
            className="relative flex h-48 touch-pan-y items-end"
            onPointerMove={point}
            onPointerDown={point}
            onPointerLeave={() => setActive(undefined)}
          >
            {['top-0', 'top-1/2'].map((position) => (
              <span
                key={position}
                className={cn('absolute inset-x-0 border-t border-border', position)}
              />
            ))}
            {columns.map(({ short, value }, index) => (
              <span
                key={short + index}
                className={cn(
                  'relative flex h-full min-w-0 flex-1 items-end justify-center px-px',
                  index === active && 'bg-foreground/5',
                )}
              >
                <span
                  className="w-full max-w-6 rounded-t-[4px] bg-leaf"
                  style={{ height: `${(value / end) * 100}%`, minHeight: value > 0 ? 2 : 0 }}
                />
              </span>
            ))}
          </div>
          <div className="flex border-t border-muted-foreground pt-1 text-muted-foreground">
            {columns.map(({ short }, index) => (
              <span key={short + index} className="min-w-0 flex-1 overflow-visible">
                {index % labelEvery === 0 && <span className="whitespace-nowrap">{short}</span>}
              </span>
            ))}
          </div>
        </div>
      </div>
      <details className="mt-3">
        <summary className="inline-flex min-h-11 cursor-pointer items-center font-semibold underline underline-offset-4">
          Show {title.toLowerCase()} as a table
        </summary>
        <table className="mt-2 w-full max-w-md border-collapse text-left">
          <thead>
            <tr className="border-b-2 border-foreground">
              <th className="py-1.5 pr-6">{days.length > MAX_DAYS ? 'Week' : 'Day'}</th>
              <th className="py-1.5 text-right">{title}</th>
            </tr>
          </thead>
          <tbody>
            {columns.map(({ label, value }) => (
              <tr key={label} className="border-b border-border">
                <td className="py-1.5 pr-6">{label}</td>
                <td className="py-1.5 text-right tabular-nums">{format(value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
