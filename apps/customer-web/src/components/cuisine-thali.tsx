'use client';

import { useCuisines } from '@tastora/api-client/react';
import type { Cuisine } from '@tastora/types';
import { Button } from '@tastora/ui';

/** Fill and text colour of each bowl, in serving order. All pairs meet WCAG AA contrast. */
const BOWLS = [
  { fill: '#b34a00', text: '#ffffff' }, // sambar
  { fill: '#0b5d3b', text: '#ffffff' }, // palak
  { fill: '#7d1842', text: '#ffffff' }, // beetroot
  { fill: '#f6d56b', text: '#06331f' }, // dal
  { fill: '#8a2f12', text: '#ffffff' }, // rogan josh
  { fill: '#fdf6e6', text: '#06331f' }, // curd
  { fill: '#4b6b14', text: '#ffffff' }, // coriander chutney
  { fill: '#f3a9b8', text: '#06331f' }, // gulkand
] as const;

/** More bowls than this and the names no longer fit; the rest are listed under the plate. */
const MAX_BOWLS = 10;
const PLACEHOLDER_BOWLS = 8;
/** Distance from the centre of the plate to the centre of a bowl, as a share of its width. */
const RING_RADIUS = 34.5;

export function CuisineThali() {
  const { data, error, isPending, isFetching, refetch } = useCuisines();
  const served = data?.slice(0, MAX_BOWLS) ?? [];
  const rest = data?.slice(MAX_BOWLS) ?? [];

  return (
    <section aria-label="Cuisines" className="mx-auto w-full max-w-[36rem]">
      <div className="thali relative aspect-square rounded-full">
        {isPending && <Ring items={Array.from({ length: PLACEHOLDER_BOWLS }, () => null)} />}
        {served.length > 0 && <Ring items={served} />}
        <div className="absolute inset-[27%] grid place-items-center text-center">
          {isPending && <p role="status">Loading cuisines</p>}
          {error && (
            <div role="alert">
              <p className="font-semibold">{error.message}</p>
              <Button className="mt-4" onClick={() => refetch()} disabled={isFetching}>
                {isFetching ? 'Loading' : 'Load cuisines'}
              </Button>
            </div>
          )}
          {data?.length === 0 && <p>No cuisines have been added yet. Check back soon.</p>}
          {served.length > 0 && <Rice />}
        </div>
      </div>
      {rest.length > 0 && (
        <p className="mt-6 text-center">Also {rest.map((cuisine) => cuisine.name).join(', ')}.</p>
      )}
    </section>
  );
}

function Ring({ items }: { items: (Cuisine | null)[] }) {
  // The widest bowl that leaves a gap to its neighbours, up to a comfortable maximum.
  const size = Math.min(25, 2 * RING_RADIUS * Math.sin(Math.PI / Math.max(items.length, 2)) * 0.92);

  return (
    <ul aria-hidden={items[0] === null || undefined}>
      {items.map((cuisine, index) => {
        const angle = (index / items.length) * 2 * Math.PI - Math.PI / 2;
        const bowl = BOWLS[index % BOWLS.length]!;
        return (
          <li
            key={cuisine?.id ?? index}
            className="katori absolute grid -translate-1/2 place-items-center rounded-full p-[1.5%] text-center text-[clamp(0.8rem,3.4vw,1.1875rem)] leading-[1.05] font-semibold"
            style={{
              width: `${size}%`,
              height: `${size}%`,
              // Rounded so the server and the browser print the same value.
              left: `${(50 + RING_RADIUS * Math.cos(angle)).toFixed(3)}%`,
              top: `${(50 + RING_RADIUS * Math.sin(angle)).toFixed(3)}%`,
              background: cuisine ? bowl.fill : undefined,
              color: bowl.text,
            }}
          >
            {cuisine?.name}
          </li>
        );
      })}
    </ul>
  );
}

function Rice() {
  return <div aria-hidden className="rice size-[78%] rounded-full" />;
}
