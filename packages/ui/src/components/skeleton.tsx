import type { ComponentProps } from 'react';
import { cn } from '../lib';

export function Skeleton({ className, ...props }: ComponentProps<'span'>) {
  return (
    <span
      aria-hidden
      className={cn('block rounded-md bg-foreground/10 motion-safe:animate-pulse', className)}
      {...props}
    />
  );
}
