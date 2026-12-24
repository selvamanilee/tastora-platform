'use client';

import { useApi } from '@tastora/api-client/react';
import { cn } from '../lib';

/** A stored picture. The API has already sized it, so it does not go through an image optimizer. */
export function Photo({ id, alt, className }: { id: string; alt: string; className?: string }) {
  const { client } = useApi();
  return (
    <img
      src={client.imageUrl(id)}
      alt={alt}
      loading="lazy"
      className={cn('rounded-md bg-muted object-cover', className)}
    />
  );
}
