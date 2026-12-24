import type { FoodType } from '@tastora/types';

const MARKS: Record<FoodType, { label: string; color: string }> = {
  veg: { label: 'Veg', color: '#0b7a3b' },
  egg: { label: 'Contains egg', color: '#b07a00' },
  non_veg: { label: 'Non-veg', color: '#8b3a1a' },
};

/** The mark printed on Indian food packets: a circle for veg, a triangle for non-veg. */
export function FoodMark({ type }: { type: FoodType }) {
  const { label, color } = MARKS[type];
  return (
    <svg viewBox="0 0 16 16" role="img" aria-label={label} className="size-4 shrink-0">
      <rect x="1" y="1" width="14" height="14" fill="#fff" stroke={color} strokeWidth="1.75" />
      {type === 'non_veg' ? (
        <path d="M8 4 12.2 11.5H3.8Z" fill={color} />
      ) : (
        <circle cx="8" cy="8" r="3.75" fill={color} />
      )}
    </svg>
  );
}
