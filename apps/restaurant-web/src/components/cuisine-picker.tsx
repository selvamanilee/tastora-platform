'use client';

import { useCuisines } from '@tastora/api-client/react';
import type { Cuisine } from '@tastora/types';
import { cn, QueryView } from '@tastora/ui';

/** `current` keeps showing a cuisine the restaurant has, even if it is no longer offered. */
export function CuisinePicker({
  selected,
  current = [],
  error,
  onChange,
}: {
  selected: string[];
  current?: Cuisine[];
  error?: string;
  onChange: (ids: string[]) => void;
}) {
  const query = useCuisines();
  return (
    <fieldset>
      <legend className="font-semibold">Cuisines</legend>
      <p className={cn('mb-2', error ? 'font-medium text-destructive' : 'text-muted-foreground')}>
        {error ?? 'Choose up to five.'}
      </p>
      <QueryView query={query} loadingLabel="Loading cuisines">
        {(cuisines) => (
          <div className="grid gap-x-6 sm:grid-cols-2">
            {[...cuisines, ...current.filter((c) => !cuisines.some((o) => o.id === c.id))].map(
              (cuisine) => (
                <label key={cuisine.id} className="flex min-h-11 cursor-pointer items-center gap-3">
                  <input
                    type="checkbox"
                    name="cuisineIds"
                    className="size-5 shrink-0 accent-leaf"
                    checked={selected.includes(cuisine.id)}
                    onChange={(event) =>
                      onChange(
                        event.target.checked
                          ? [...selected, cuisine.id]
                          : selected.filter((id) => id !== cuisine.id),
                      )
                    }
                  />
                  {cuisine.name}
                </label>
              ),
            )}
          </div>
        )}
      </QueryView>
    </fieldset>
  );
}
