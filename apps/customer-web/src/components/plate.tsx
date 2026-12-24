import type { Cuisine } from '@tastora/types';
import { cn } from '@tastora/ui';
import { useBowlColors } from '@/lib/bowls';

/** Where the bowls go, for one to five of them. */
const SPOTS = [
  [[50, 50]],
  [
    [34, 50],
    [66, 50],
  ],
  [
    [50, 32],
    [33, 61],
    [67, 61],
  ],
  [
    [35, 35],
    [65, 35],
    [35, 65],
    [65, 65],
  ],
  [
    [50, 26],
    [74, 44],
    [65, 72],
    [35, 72],
    [26, 44],
  ],
];

/** Stands in for a picture: a thali with one bowl for each cuisine, in that cuisine's colour. */
export function Plate({ cuisines, className }: { cuisines: Cuisine[]; className?: string }) {
  const colors = useBowlColors(cuisines).slice(0, SPOTS.length);
  const spots = SPOTS[colors.length - 1] ?? [];
  return (
    <div
      aria-hidden
      className={cn('relative overflow-hidden rounded-md bg-turmeric/45', className)}
    >
      <div className="thali absolute top-1/2 left-1/2 aspect-square h-[112%] -translate-1/2 rounded-full">
        {spots.map(([left, top], index) => (
          <span
            key={index}
            className="katori-small absolute size-[27%] -translate-1/2 rounded-full"
            style={{ left: `${left}%`, top: `${top}%`, background: colors[index] }}
          />
        ))}
      </div>
    </div>
  );
}
