'use client';

import { cn, SelectField } from '@tastora/ui';
import type { ReactNode } from 'react';

export function FilterToggle({
  on,
  onChange,
  children,
}: {
  on: boolean;
  onChange: (value: 'true' | undefined) => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={() => onChange(on ? undefined : 'true')}
      className={cn(
        'min-h-12 rounded-md border-2 px-4 font-semibold',
        on ? 'border-leaf bg-leaf text-white' : 'border-muted-foreground bg-white',
      )}
    >
      {children}
    </button>
  );
}

export function SortSelect<T extends string>({
  value,
  labels,
  onChange,
}: {
  value: T;
  labels: Record<T, string>;
  onChange: (value: string) => void;
}) {
  return (
    <SelectField
      label="Sort by"
      hideLabel
      className="min-w-52 font-semibold"
      value={value}
      onChange={(event) => onChange(event.target.value)}
    >
      {(Object.keys(labels) as T[]).map((key) => (
        <option key={key} value={key}>
          {labels[key]}
        </option>
      ))}
    </SelectField>
  );
}
