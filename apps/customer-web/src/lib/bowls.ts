import { useCuisines } from '@tastora/api-client/react';
import type { Cuisine } from '@tastora/types';

/** Fill and text colour of each bowl, in serving order. All pairs meet WCAG AA contrast. */
export const BOWLS = [
  { fill: '#b34a00', text: '#ffffff' }, // sambar
  { fill: '#0b5d3b', text: '#ffffff' }, // palak
  { fill: '#7d1842', text: '#ffffff' }, // beetroot
  { fill: '#f6d56b', text: '#06331f' }, // dal
  { fill: '#8a2f12', text: '#ffffff' }, // rogan josh
  { fill: '#fdf6e6', text: '#06331f' }, // curd
  { fill: '#4b6b14', text: '#ffffff' }, // coriander chutney
  { fill: '#f3a9b8', text: '#06331f' }, // gulkand
] as const;

export const bowlAt = (index: number) => BOWLS[index % BOWLS.length]!;

/** The colours these cuisines have everywhere else on the site. */
export function useBowlColors(cuisines: Cuisine[]): string[] {
  const { data = [] } = useCuisines();
  return cuisines.map(
    ({ id }) =>
      bowlAt(
        Math.max(
          0,
          data.findIndex((c) => c.id === id),
        ),
      ).fill,
  );
}
