import type { ReactNode } from 'react';
import { cn } from '../lib';

const TONES = {
  neutral: 'bg-steel text-leaf-deep',
  waiting: 'bg-turmeric text-leaf-deep',
  good: 'bg-leaf text-white',
  bad: 'bg-destructive text-white',
};
export type StatusTone = keyof typeof TONES;

export function StatusTag({ tone, children }: { tone: StatusTone; children: ReactNode }) {
  return (
    <span
      className={cn(
        'inline-block rounded-sm px-2 py-0.5 text-[0.9375rem] font-semibold whitespace-nowrap',
        TONES[tone],
      )}
    >
      {children}
    </span>
  );
}
