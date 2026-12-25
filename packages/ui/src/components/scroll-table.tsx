import type { ComponentProps } from 'react';
import { cn } from '../lib';

/** Lets a wide table scroll sideways on a small screen. Takes focus, so that arrow keys scroll it. */
export function ScrollTable({
  label,
  className,
  ...props
}: { label: string } & Omit<ComponentProps<'div'>, 'aria-label'>) {
  return (
    <div
      role="region"
      aria-label={label}
      tabIndex={0}
      className={cn('relative overflow-x-auto', className)}
      {...props}
    />
  );
}
