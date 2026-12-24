'use client';

import { dayRangeSchema } from '@tastora/schemas';
import type { DayRange } from '@tastora/types';
import { useState } from 'react';
import { Button } from '../components/button';
import { TextField } from '../components/text-field';
import { daysAgo } from '../dates';

const lastDays = (days: number): DayRange => ({ from: daysAgo(days - 1), to: daysAgo(0) });
const PRESETS: { label: string; range: () => DayRange }[] = [
  { label: 'Last 7 days', range: () => lastDays(7) },
  { label: 'Last 30 days', range: () => lastDays(30) },
  { label: 'This month', range: () => ({ from: `${daysAgo(0).slice(0, 7)}-01`, to: daysAgo(0) }) },
];

/** The last 30 days, until someone chooses others. */
export function useDayRange() {
  const [range, setRange] = useState(() => lastDays(30));
  return { range, setRange };
}

/** Chooses days in India. What cannot be used is explained, and the report stays as it is. */
export function DayRangePicker({
  range,
  onChange,
}: {
  range: DayRange;
  onChange: (range: DayRange) => void;
}) {
  const [typed, setTyped] = useState(range);
  const result = dayRangeSchema.safeParse(typed);
  const errorFor = (name: string) =>
    result.error?.issues.find(({ path }) => path[0] === name)?.message;
  const change = (next: DayRange) => {
    setTyped(next);
    const checked = dayRangeSchema.safeParse(next);
    if (checked.success) onChange(checked.data);
  };
  return (
    <div className="flex flex-wrap items-start gap-x-4 gap-y-3 sm:gap-x-6">
      <TextField
        label="From"
        type="date"
        className="w-[calc(50%-0.5rem)] min-w-36 sm:w-44"
        max={daysAgo(0)}
        value={typed.from}
        error={errorFor('from')}
        onChange={(event) => change({ ...typed, from: event.target.value })}
      />
      <TextField
        label="To"
        type="date"
        className="w-[calc(50%-0.5rem)] min-w-36 sm:w-44"
        max={daysAgo(0)}
        value={typed.to}
        error={errorFor('to')}
        onChange={(event) => change({ ...typed, to: event.target.value })}
      />
      <div className="flex flex-wrap gap-x-5 sm:pt-8">
        {PRESETS.map(({ label, range: preset }) => (
          <Button key={label} variant="link" onClick={() => change(preset())}>
            {label}
          </Button>
        ))}
      </div>
    </div>
  );
}
