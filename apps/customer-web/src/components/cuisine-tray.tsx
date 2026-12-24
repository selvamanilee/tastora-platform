'use client';

import { useCuisines } from '@tastora/api-client/react';
import { Button, cn, Skeleton } from '@tastora/ui';
import { bowlAt } from '@/lib/bowls';

/** Cuisines as a row of bowls. Choosing one filters the restaurants; choosing it again stops. */
export function CuisineTray({
  selected,
  onSelect,
}: {
  selected: string | undefined;
  onSelect: (slug: string | undefined) => void;
}) {
  const { data, error, refetch, isFetching } = useCuisines();
  if (error && !data) {
    return (
      <p role="alert">
        {error.message}{' '}
        <Button variant="link" onClick={() => refetch()} disabled={isFetching}>
          Load cuisines
        </Button>
      </p>
    );
  }
  if (data?.length === 0) return null;
  return (
    <div
      role="group"
      aria-label="Cuisines"
      className="-mx-5 flex gap-3 overflow-x-auto px-5 pt-2 pb-5 sm:-mx-10 sm:gap-5 sm:px-10 lg:mx-0 lg:px-1"
    >
      {!data &&
        Array.from({ length: 8 }, (_, i) => (
          <Skeleton key={i} className="size-20 shrink-0 rounded-full sm:size-24" />
        ))}
      {data?.map(({ id, slug, name }, index) => {
        const { fill, text } = bowlAt(index);
        const on = slug === selected;
        return (
          <button
            key={id}
            type="button"
            aria-pressed={on}
            onClick={() => onSelect(on ? undefined : slug)}
            style={{ background: fill, color: text }}
            className={cn(
              'katori grid size-20 shrink-0 place-items-center rounded-full p-1.5 text-center text-base leading-[1.05] font-semibold sm:size-24 sm:text-[1.0625rem]',
              'focus-visible:outline-leaf-deep',
              on && 'katori-chosen',
            )}
          >
            {name}
          </button>
        );
      })}
    </div>
  );
}
